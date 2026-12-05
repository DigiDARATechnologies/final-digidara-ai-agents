"""Small, local resume text extraction for resume-based interviews.

Only interview-relevant sections are returned. The uploaded file and complete
text are never written to disk or stored in the interview database.
"""

from __future__ import annotations

import io
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree


MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_TEXT_CHARS = 40_000
MAX_SECTION_LINES = 14
MAX_LINE_CHARS = 260

_ALIASES = {
    "skills": {"skill", "skills", "technical skills", "key skills", "core skills", "core competencies", "technologies", "technical competencies", "technical expertise", "tools and technologies", "technology stack", "areas of expertise", "competencies", "programming languages"},
    "projects": {"project", "projects", "academic projects", "personal projects", "selected projects", "project experience", "key projects"},
    "experience": {"experience", "work experience", "professional experience", "employment history", "work history", "professional background", "career history"},
    "internships": {"internship", "internships", "internship experience", "internship experience and training", "internship training"},
}
_OTHER_HEADINGS = {
    "summary", "profile", "professional summary", "objective", "education",
    "certification", "certifications", "licenses", "awards", "achievements",
    "interests", "references", "contact", "additional information",
}


class ResumeExtractionError(ValueError):
    """A resume file was invalid or did not contain readable text."""


def extract_resume_context(filename: str, raw: bytes) -> dict:
    """Extract and categorize interview context without persisting the source."""
    if not raw or len(raw) > MAX_FILE_BYTES:
        raise ResumeExtractionError("Upload a non-empty resume smaller than 5 MB.")
    suffix = Path(filename or "").suffix.casefold()
    if suffix == ".txt":
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = raw.decode("cp1252", errors="replace")
    elif suffix == ".docx":
        text = _docx_text(raw)
    elif suffix == ".pdf":
        text = _pdf_text(raw)
    else:
        raise ResumeExtractionError("Use a PDF, DOCX, or TXT resume.")

    text = _clean_text(text)
    if not text:
        raise ResumeExtractionError("No readable text was found in that resume.")
    if len(text) > MAX_TEXT_CHARS:
        text = text[:MAX_TEXT_CHARS]

    sections = _split_sections(text)
    skills = _skill_items(sections.get("skills", []))
    projects = _clean_section(sections.get("projects", []))
    experience = _clean_section(sections.get("experience", []))
    internships = _clean_section(sections.get("internships", []))

    # Resume headings are inconsistent, and some PDF layouts flatten columns.
    # Recover explicit content cues from extracted text before rejecting it.
    lines = text.splitlines()
    if not skills:
        skills = _skills_from_text(text)
    if not projects:
        projects = _clean_section([line for line in lines if re.search(r"\b(project|capstone|developed|implemented|built|designed)\b", line, re.I)])
    if not internships:
        internships = _clean_section([line for line in lines if re.search(r"\b(intern(ship)?|trainee)\b", line, re.I)])
    if not experience:
        experience = _clean_section([
            line for line in lines
            if re.search(r"\b(worked|employment|professional|engineer|developer|analyst|manager|consultant|company|organization)\b", line, re.I)
            and not re.search(r"\b(intern(ship)?|project|capstone)\b", line, re.I)
        ])

    # Some resumes put internships under a general Experience heading.
    if not internships and experience:
        internship_lines = [line for line in experience if re.search(r"\bintern(ship)?\b", line, re.I)]
        if internship_lines:
            internships = internship_lines[:6]
            experience = [line for line in experience if line not in internship_lines]

    context = {
        "skills": skills[:12],
        "projects": projects[:8],
        "experience": experience[:8],
        "internships": internships[:8],
    }
    if not any(context.values()):
        context["experience"] = _clean_section(lines)[:8]
    if not any(context.values()):
        raise ResumeExtractionError("No usable resume text was found. Try a text-based PDF, DOCX, or TXT file.")
    return context


def _pdf_text(raw: bytes) -> str:
    if not raw.startswith(b"%PDF"):
        raise ResumeExtractionError("The PDF file is invalid or corrupted.")
    try:
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(raw), strict=False)
        if reader.is_encrypted:
            raise ResumeExtractionError("Password-protected PDFs cannot be read. Upload an unlocked copy.")
        return "\n".join(page.extract_text() or "" for page in reader.pages[:20])
    except ResumeExtractionError:
        raise
    except ImportError as exc:
        raise ResumeExtractionError(
            "PDF reading support is missing from the Mock Interview backend. Install its requirements and restart it, or upload DOCX/TXT."
        ) from exc
    except Exception as exc:
        raise ResumeExtractionError("The PDF text could not be extracted. Try a text-based PDF or TXT file.") from exc


def _docx_text(raw: bytes) -> str:
    if not raw.startswith(b"PK"):
        raise ResumeExtractionError("The DOCX file is invalid or corrupted.")
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            if "word/document.xml" not in archive.namelist():
                raise ResumeExtractionError("The DOCX file does not contain a readable document.")
            root = ElementTree.fromstring(archive.read("word/document.xml"))
        namespace = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        paragraphs = []
        for paragraph in root.findall(".//w:p", namespace):
            value = "".join(node.text or "" for node in paragraph.findall(".//w:t", namespace)).strip()
            if value:
                paragraphs.append(value)
        return "\n".join(paragraphs)
    except ResumeExtractionError:
        raise
    except Exception as exc:
        raise ResumeExtractionError("The DOCX text could not be extracted.") from exc


def _clean_text(text: str) -> str:
    text = str(text or "").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)
    text = re.sub(r"[ \t]+", " ", text)
    return "\n".join(line.strip() for line in text.splitlines() if line.strip())


def _header(line: str) -> tuple[str | None, str]:
    clean = re.sub(r"^[\s•●▪*-]+", "", line).strip()
    label, separator, remainder = clean.partition(":")
    key = re.sub(r"[^a-z ]", "", label.casefold()).strip()
    for category, aliases in _ALIASES.items():
        if key in aliases or any(key.startswith(alias + " ") for alias in aliases if len(alias) > 5):
            return category, remainder.strip() if separator else ""
    if len(key.split()) <= 6:
        if "internship" in key:
            return "internships", remainder.strip() if separator else ""
        if "project" in key:
            return "projects", remainder.strip() if separator else ""
        if "skill" in key or "technology" in key or "technologies" in key:
            return "skills", remainder.strip() if separator else ""
        if "experience" in key or "employment" in key or "work history" in key:
            return "experience", remainder.strip() if separator else ""
    if key in _OTHER_HEADINGS:
        return "", ""
    return None, ""


def _split_sections(text: str) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {}
    current = None
    for line in text.splitlines():
        category, inline = _header(line)
        if category is not None:
            current = category
            if not category:
                continue
            sections.setdefault(category, [])
            if inline:
                sections[category].append(inline)
            continue
        if current:
            sections.setdefault(current, []).append(line)
    return sections


def _strip_contact_data(value: str) -> str:
    value = re.sub(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", "[email]", value)
    value = re.sub(r"(?:https?://|www\.)\S+", "[link]", value, flags=re.I)
    value = re.sub(r"\+?\d[\d ()-]{7,}\d", "[phone]", value)
    return value[:MAX_LINE_CHARS].strip()


def _clean_section(lines: list[str]) -> list[str]:
    return [
        clean for line in lines
        if (clean := _strip_contact_data(re.sub(r"^[\s•●▪*-]+", "", line).strip()))
    ][:MAX_SECTION_LINES]


def _skill_items(lines: list[str]) -> list[str]:
    items = []
    seen = set()
    for line in lines:
        clean = re.sub(r"^[\s•●▪*-]+", "", line).strip()
        clean = re.sub(r"^[^:]{2,40}:\s*", "", clean)
        for item in re.split(r"[,;|•\n]+", clean):
            item = _strip_contact_data(item.strip(" -"))
            key = item.casefold()
            if item and key not in seen:
                seen.add(key)
                items.append(item)
    return items


def _skills_from_text(text: str) -> list[str]:
    """Pick explicit technology names if a resume has no Skills heading."""
    known = (
        "Python", "Java", "JavaScript", "TypeScript", "C++", "C#", "SQL",
        "HTML", "CSS", "React", "Angular", "Vue", "Node.js", "Django",
        "Flask", "FastAPI", "Spring Boot", ".NET", "AWS", "Azure", "GCP",
        "Docker", "Kubernetes", "Git", "Linux", "MySQL", "PostgreSQL",
        "MongoDB", "Power BI", "Tableau", "Excel", "Pandas", "NumPy",
        "TensorFlow", "PyTorch", "Machine Learning", "Data Analysis",
        "Figma", "Communication", "Project Management",
    )
    return [name for name in known if re.search(rf"(?<![\w]){re.escape(name)}(?![\w])", text, re.I)][:12]
