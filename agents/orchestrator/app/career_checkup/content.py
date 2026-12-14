"""SkillDARA Career Health Checkup: the questions, the check questions, the bands, the
ready-written tips and the SkillDARA agents a report may recommend.

Ten self-rating questions, two in each of five areas, worth 0 / 5 / 10 points. The
score itself never comes from an AI: service.score() works it out from these points.
"""

QUESTION_VERSION = "v1.0 (09 Dec 2026)"

AREAS = [
    {"key": "tech", "label": "Technical skills"},
    {"key": "apt", "label": "Aptitude"},
    {"key": "comm", "label": "Communication"},
    {"key": "intv", "label": "Resume & interview"},
    {"key": "proj", "label": "Projects & career direction"},
]
AREA_ORDER = [a["key"] for a in AREAS]
AREA_LABEL = {a["key"]: a["label"] for a in AREAS}


def _q(qid, area, text, options, tip):
    return {
        "id": qid, "area": area, "text": text, "tip": tip,
        "options": [{"id": oid, "points": pts, "text": t} for oid, pts, t in options],
    }


QUESTIONS = [
    _q("Q01", "tech", "How strong are you in the main skill for the job you want?", [
        ("a", 0, "I haven't started practising on my own."),
        ("b", 5, "I follow tutorials or practise sometimes."),
        ("c", 10, "I solve problems and build small things without help."),
    ], "Pick the one core skill for your target job and practise it for 30 minutes every day."),
    _q("Q02", "tech", "How often did you practise that skill in the last 30 days?", [
        ("a", 0, "Not at all."),
        ("b", 5, "A few times."),
        ("c", 10, "Every week or more."),
    ], "Set a fixed practice slot, for example 3 days a week, and track the problems you solve."),
    _q("Q03", "apt", "How do you handle aptitude questions (maths, logic, verbal)?", [
        ("a", 0, "I have never tried them."),
        ("b", 5, "I have tried, but I run out of time."),
        ("c", 10, "I practise and finish most of them in time."),
    ], "Solve 10 aptitude questions a day, mixing maths, logic and verbal."),
    _q("Q04", "apt", "Have you taken a timed mock aptitude test?", [
        ("a", 0, "Never."),
        ("b", 5, "Once or twice."),
        ("c", 10, "Regularly, and I track my score."),
    ], "Take one timed mock test every week and note your score to see it grow."),
    _q("Q05", "comm", "How comfortable are you speaking English in a group discussion or interview?", [
        ("a", 0, "I avoid speaking."),
        ("b", 5, "I manage, but I hesitate."),
        ("c", 10, "I speak confidently."),
    ], "Speak about one topic for 2 minutes every day and record yourself to improve."),
    _q("Q06", "comm", "Can you write a professional email or a self-introduction?", [
        ("a", 0, "I have never done it."),
        ("b", 5, "Only with help."),
        ("c", 10, "Yes, confidently on my own."),
    ], "Write a short self-introduction and one professional email this week, then improve them."),
    _q("Q07", "intv", "What state is your resume in?", [
        ("a", 0, "I don't have a resume."),
        ("b", 5, "I have one, but it is not updated."),
        ("c", 10, "One page, up to date and written for the job I want."),
    ], "Build a one-page resume today and put your best project near the top."),
    _q("Q08", "intv", "How much interview practice have you had?", [
        ("a", 0, "None."),
        ("b", 5, "One or two interviews or mock interviews."),
        ("c", 10, "Regular practice with feedback."),
    ], "Do one mock interview every week and work on the feedback you get."),
    _q("Q09", "proj", "What projects can you show an employer?", [
        ("a", 0, "Only classroom work, or none."),
        ("b", 5, "One mini project."),
        ("c", 10, "A real project I can explain from start to end."),
    ], "Start one small real project you can explain end to end in an interview."),
    _q("Q10", "proj", "How clear is your career goal?", [
        ("a", 0, "I haven't decided yet."),
        ("b", 5, "I have a few options in mind."),
        ("c", 10, "I have a clear target role and know the skills it needs."),
    ], "Choose one target role and list the 5 skills it needs most."),
]
QUESTION_BY_ID = {q["id"]: q for q in QUESTIONS}
QUESTION_ORDER = [q["id"] for q in QUESTIONS]

# No check questions ("Prove it" was removed on 09 Dec 2026 to keep the checkup short).
# The scoring still supports them: add {"id", "area", "text", "options", "answer", "explain"} items here.
PROOF: list[dict] = []
PROOF_BY_ID = {p["id"]: p for p in PROOF}

WORRIES = [
    {"key": "coding", "area": "tech", "label": "Clearing coding / technical rounds"},
    {"key": "aptitude", "area": "apt", "label": "Clearing the aptitude first round"},
    {"key": "english", "area": "comm", "label": "Speaking English confidently"},
    {"key": "interview", "area": "intv", "label": "Resume and interviews"},
    {"key": "career", "area": "proj", "label": "I don't know which career to choose"},
]
WORRY_BY_KEY = {w["key"]: w for w in WORRIES}

YEARS = ["1st year", "2nd year", "3rd year", "Final year", "Graduated", "Working professional"]

CONSENT_CHANNELS = ["whatsapp", "phone", "email"]
LEAD_STATUSES = ["new", "contacted", "joined", "not_interested"]

# The same four bands as SkillDARA's Job Readiness page, so both say the same thing.
BANDS = {
    "not_ready": {"label": "Not ready yet", "min": 0,
                  "next": "Build the basics: daily practice in your weakest area and one small project."},
    "developing": {"label": "Developing", "min": 45,
                   "next": "Keep practising regularly and start timed tests and mock interviews."},
    "almost_ready": {"label": "Almost ready", "min": 70,
                     "next": "Polish your resume, practise interviews and start applying."},
    "job_ready": {"label": "Job ready", "min": 85,
                  "next": "Apply with confidence and keep sharpening your strongest skills."},
}
BAND_ORDER = ["not_ready", "developing", "almost_ready", "job_ready"]

# A 4-week plan for each area, used when the AI is not available.
AREA_PLAN = {
    "tech": ["Pick your core skill and solve 3 easy problems.", "Solve 10 problems and note the ones you got stuck on.",
             "Build one small thing using what you practised.", "Retake the problems you missed and measure your progress."],
    "apt": ["Take one timed aptitude test to know where you stand.", "Practise 10 questions a day on your weakest topic.",
            "Take a second timed test and compare your score.", "Focus on speed: finish a full test within time."],
    "comm": ["Record a 2-minute self-introduction.", "Speak on one topic daily and write one professional email.",
             "Practise a group-discussion style answer.", "Re-record your introduction and compare with week 1."],
    "intv": ["Build or update a one-page resume.", "Do your first mock interview.",
             "Work on the feedback and practise common HR questions.", "Do a second mock interview and compare."],
    "proj": ["Choose one target role and list the skills it needs.", "Pick a small real project idea for that role.",
             "Build the project and write what you did.", "Add the project to your resume and practise explaining it."],
}

# SkillDARA agents the report may recommend (public pages under /agents/<slug>/).
CATALOG = [
    {"id": "coding-practice", "name": "Coding Practice", "areas": ["tech"],
     "desc": "Real coding problems with test runs, hidden test cases and an AI tutor.",
     "why": "Practise real problems daily with instant feedback."},
    {"id": "aptitude-trainer", "name": "Aptitude Trainer", "areas": ["apt"],
     "desc": "Quantitative, logical and verbal practice with timed tests and explanations.",
     "why": "Timed aptitude tests with step-by-step explanations."},
    {"id": "communication-coach", "name": "Communication Coach", "areas": ["comm"],
     "desc": "Pronunciation, speaking and writing practice scored by AI, with daily challenges.",
     "why": "Daily speaking and writing practice scored by AI."},
    {"id": "mock-interview", "name": "Mock Interview Agent", "areas": ["intv", "comm"],
     "desc": "Technical and HR interview rounds with per-answer scoring and feedback.",
     "why": "Practise real interview rounds and get feedback on every answer."},
    {"id": "resume-builder", "name": "Resume Builder", "areas": ["intv"],
     "desc": "Create, analyse and export ATS-friendly resumes in a guided flow.",
     "why": "Build a one-page, ATS-friendly resume in minutes."},
    {"id": "capstone-project", "name": "Capstone Project Agent", "areas": ["proj", "tech"],
     "desc": "Take a project from topic to graded submission with review.",
     "why": "Get a real project topic, build it and have it reviewed."},
    {"id": "job-agent", "name": "Job Agent", "areas": ["proj"],
     "desc": "Finds roles that match your profile and explains the fit.",
     "why": "See which jobs fit you and what skills they ask for."},
    {"id": "ai-certification", "name": "AI Certification Agent", "areas": ["proj", "tech"],
     "desc": "Chat-based assessments and downloadable certificates for employers.",
     "why": "Earn a certificate you can show employers."},
]
CATALOG_BY_ID = {c["id"]: c for c in CATALOG}
