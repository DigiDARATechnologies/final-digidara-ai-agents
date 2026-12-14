import ast
import hashlib
import logging
import re
from difflib import SequenceMatcher
from collections import Counter
from decimal import Decimal, DivisionByZero, InvalidOperation
from fractions import Fraction
from ..utils.security import clean_text
from ..utils.explanation import normalize_explanation
from ..utils.code_formatting import apply_structured_code_fields, canonicalize_unlabelled_fences, normalize_fenced_text, validate_fenced_code
from ..topic_config import CATEGORY_PRACTICE_TOPICS
from .role_topics import SKILL_TOPIC_RULES


INTERNAL_TOKEN_PATTERN=re.compile(
    r"\b(?:scenario[_\s-]?seed|variation[_\s-]?seed|batch[_\s-]?id|prompt[_\s-]?version)\b",
    re.IGNORECASE,
)
NUMBER_PATTERN=re.compile(
    r"(?<!\w)(?P<number>-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(?P<percent>%?)(?!\w)"
)


LOCAL_SUFFIX_PATTERN=re.compile(r"\s*\(\s*(?:local\s+practice|local\s+question)\s+[a-z0-9-]{4,}\s*\)\s*$",re.IGNORECASE)
UUID_SUFFIX_PATTERN=re.compile(r"\s*\(?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\)?\s*$",re.IGNORECASE)
STOP_WORDS={"a","an","the","is","are","what","which","does","do","of","for","in","on","to","with","and","or","while","when","how","can","be","this","that","it","its","as","from","by"}
CONCEPT_PATTERNS={
    "ram":re.compile(r"\b(?:ram|random access memory)\b",re.IGNORECASE),
    "cpu-scheduling":re.compile(r"\b(?:cpu scheduling|cpu scheduler|process scheduling|time quantum)\b",re.IGNORECASE),
    "kernel":re.compile(r"\bkernel\b",re.IGNORECASE),
    "fifo-queue":re.compile(r"\b(?:first in first out|fifo|queue)\b",re.IGNORECASE),
}


CONCEPT_MAX_CONTENT_WORDS=8
TEMPLATE_GENERIC_WORDS=STOP_WORDS|{"many","much","following","primary","main","purpose","function","common","best","true","correct","statement","you","if","there","will","each","their","they","all","some","into","at","has","have","was","were","who","not","find","number","total","value","question","given"}
NUMBER_SERIES_PATTERN=re.compile(r"\d+\s*,\s*\d+\s*,\s*\d+")
TEMPLATE_RATIO=.72
TEMPLATE_WORD_OVERLAP=.6

_PLACEHOLDER_PATTERN = re.compile(
    r"(?:\[\s*(?:x|y|z|value|number|blank)\s*\]|(?<!\d)\.{3,}|\?{2,}|\b(?:etc\.?|as follows)\b)",
    re.IGNORECASE,
)
_TOPIC_IDENTIFICATION_PLACEHOLDER = re.compile(
    r"\b(?:practice\s+item|assigned\s+topic|configured\s+topic|which\s+response\s+correctly\s+identifies|"
    r"assessment\s+dataset|in\s+slot\s+\d+|best\s+applies\s+to\s+.+\s+here)\b",
    re.IGNORECASE,
)
_QUESTION_START_PATTERN = re.compile(
    r"^(?:what|which|who|whom|where|when|why|how|is|are|does|do|can|could|should|find|choose|select|identify|determine|complete|calculate|consider|given|change|convert|rewrite|transform|rephrase|fill|read|solve|evaluate|simplify|express|state|name|list|explain|compare|arrange|using|suppose|assume|if)\b",
    re.IGNORECASE,
)
_ASSUMPTION_WORDS = re.compile(
    r"\b(?:average[- ]case|worst[- ]case|best[- ]case|amortized|undirected|directed|"
    r"one[- ]way|two[- ]way|per pair|only|without|assuming|when|under|given|"
    r"in this scenario|all other|relative order|search structure|index on)\b",
    re.IGNORECASE,
)


_LATEX_COMMAND_RE = re.compile(
    r"\\(?:overline|underline|frac|dfrac|tfrac|sqrt|times|div|cdot|pm|leq|geq|neq|approx|infty|alpha|beta|gamma|theta|pi|sum|prod|left|right|text|mathrm|mathbf|begin|end)\b",
    re.IGNORECASE,
)
_LATEX_MATH_DOLLAR_RE = re.compile(
    r"\$[^$\n]*(?:\\[A-Za-z]+|[\^_{}])[^$\n]*\$|\$[A-Za-z]\$"
)


def _validate_plain_text_no_latex(question, options, explanation, *, technical=False):
    for field_text in (question, *options.values(), explanation):
        check_text = re.sub(r"```[\s\S]*?```", "", str(field_text or "")) if technical else str(field_text or "")
        if _LATEX_COMMAND_RE.search(check_text) or _LATEX_MATH_DOLLAR_RE.search(check_text):
            raise ValueError("generated content contains raw LaTeX formatting")


def _option_key(value):
    """Normalize an option enough to catch equivalent distractors."""
    raw = str(value or "").strip().replace(",", "")
    relation = re.fullmatch(r"([A-Z])\s*(>=|<=|>|<|=)\s*([A-Z])", raw, re.IGNORECASE)
    if relation:
        left, operator, right = relation.groups()
        return f"relation:{left.upper()}:{operator}:{right.upper()}"
    # Keep decimal punctuation while checking numeric options.  Converting
    # ``20.0`` to word tokens first would turn it into ``20 0`` and miss the
    # equivalence with ``20``.
    numeric = re.fullmatch(r"[-+]?\d+(?:\.\d+)?", raw)
    if numeric:
        try:
            return f"number:{Decimal(numeric.group()).normalize():f}"
        except InvalidOperation:
            pass
    normalized = _normalized_words(raw)
    return normalized


_SHORT_MATH_TOPICS = frozenset({"simplification", "surds & indices", "fractions & decimals"})
_SHORT_MATH_STEM_RE = re.compile(
    r"^\s*(?:evaluate|simplify|compute|find(?:\s+the\s+(?:value|result)\s+of)?)\s+(.+?)\s*[.?]?\s*$",
    re.IGNORECASE,
)


def _is_valid_short_math_stem(question):
    match = _SHORT_MATH_STEM_RE.match(question or "")
    if not match:
        return False
    expr = match.group(1).strip()
    if not expr or not re.search(r"\d", expr):
        return False
    # Normalize common unicode math symbols for structural checks.
    sup_map = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻", "0123456789+-")
    normalized = (
        expr.replace("×", "*")
        .replace("÷", "/")
        .replace("−", "-")
    )
    normalized = re.sub(r"([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)", lambda m: "^" + m.group(1).translate(sup_map), normalized)
    depth = 0
    for ch in normalized:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
            if depth < 0:
                return False
    if depth != 0:
        return False
    if re.search(r"\(\s*\)|\[\s*\]", normalized):
        return False
    if re.match(r"^[+*/^xX]", normalized) or re.search(r"(?:[+\-*/^√]|(?<=\s)[xX])\s*$", normalized):
        return False
    # Require at least one binary operator between operands.
    has_binary_op = bool(
        re.search(r"(?:\d|\))\s*(?:[+*/^]|-|(?:\s+[xX]\s+))\s*(?:[-+√(]|\d|sqrt)", normalized, re.IGNORECASE)
    )
    if not has_binary_op:
        return False
    # Reject remaining prose/incomplete words (only allow sqrt and multiplication x).
    cleaned = re.sub(r"\bsqrt(?=\s|\d|\(|√|$)", "", normalized, flags=re.IGNORECASE)
    cleaned = re.sub(r"(?<=\d|\))\s*[xX]\s*(?=\d|\(|sqrt|√|-)", "*", cleaned, flags=re.IGNORECASE)
    if re.search(r"[A-Za-z]", cleaned):
        return False
    return True


def _validate_question_clarity(question, options, category, topic=None):
    words = re.findall(r"[A-Za-z0-9]+", question)
    allowed_short_math = (
        str(category or "").strip().casefold() == "quantitative aptitude"
        and str(topic or "").strip().casefold() in _SHORT_MATH_TOPICS
        and _is_valid_short_math_stem(question)
    )
    if len(words) < 5 and not allowed_short_math:
        raise ValueError("question is incomplete or too short")
    if _PLACEHOLDER_PATTERN.search(question):
        raise ValueError("question contains an unspecified placeholder or condition")
    if _TOPIC_IDENTIFICATION_PLACEHOLDER.search(question):
        raise ValueError("question is a topic-identification placeholder")
    if "?" not in question and not _QUESTION_START_PATTERN.search(question.strip()):
        raise ValueError("question is not a complete question")
    if re.search(r"\bA\.\s+\S+.*\bB\.\s+\S+.*\bC\.\s+\S+.*\bD\.\s+\S+", question):
        raise ValueError("question embeds inline option labels")
    if any(_normalized_words(question) == _normalized_words(value) for value in options.values()):
        raise ValueError("question duplicates an answer option")


_SKILL_RELATED_KEYWORDS = {
    "sql": ("select", "join", "inner join", "left join", "right join", "where", "group by", "order by", "having", "row_number", "rank", "dense_rank", "over", "partition by", "table", "tables", "query", "queries", "database", "primary key", "foreign key", "insert", "update", "delete", "aggregate"),
    "python": ("python", "def", "list", "tuple", "dict", "dictionary", "set", "comprehension", "lambda", "slice", "pandas", "numpy", "pip", "venv", "pep", "floor division", "modulo"),
    "java": ("java", "jvm", "jdk", "jre", "class", "interface", "extends", "implements", "arraylist", "hashmap", "public static void", "stream", "exception"),
    "javascript": ("javascript", "js", "const", "let", "var", "promise", "async", "await", "closure", "prototype", "dom", "event loop", "json", "node"),
    "react": ("react", "jsx", "component", "props", "state", "usestate", "useeffect", "hook", "hooks", "virtual dom", "redux"),
    "flask": ("flask", "blueprint", "route", "app.route", "jinja", "wsgi", "request", "response"),
    "machine learning": ("machine learning", "ml", "supervised", "unsupervised", "classification", "regression", "clustering", "overfitting", "underfitting", "gradient descent", "precision", "recall", "f1", "cross-validation", "training set"),
    "power bi": ("power bi", "dax", "power query", "slicer", "dashboard", "visual", "measure", "calculated column", "report page"),
    "excel": ("excel", "vlookup", "xlookup", "hlookup", "pivot table", "workbook", "worksheet", "cell", "sumif", "countif", "index match"),
    "data structures": ("array", "linked list", "stack", "queue", "tree", "binary tree", "bst", "heap", "hash table", "hashmap", "graph", "trie"),
    "algorithms": ("algorithm", "binary search", "quicksort", "mergesort", "bfs", "dfs", "dijkstra", "dynamic programming", "greedy", "time complexity", "big o"),
}


def _validate_saved_skill_alignment(question, options, explanation, slot):
    skill = str(slot.get("technical_skill") or "").strip()
    if not skill or slot.get("category") != "Technical Aptitude":
        return
    content = " ".join((question, *(str(value) for value in options.values()), explanation)).casefold()
    # Only aliases of the assigned skill are evidence.  Treating every saved
    # skill in technical_role_terms as evidence let a Power BI question pass a
    # Machine Learning slot merely because both skills belonged to the same
    # learner profile.
    aliases = (skill, *SKILL_TOPIC_RULES.get(skill.casefold(), ()))
    for term in aliases:
        if len(str(term).strip()) < 3:
            continue
        alias = re.escape(term.casefold()).replace(r"\ ", r"\s+")
        if re.search(rf"(?<![a-z0-9]){alias}(?![a-z0-9])", content):
            return
    skill_lower = skill.casefold()
    for key, keywords in _SKILL_RELATED_KEYWORDS.items():
        if re.search(rf"(?<![a-z0-9]){re.escape(key)}(?![a-z0-9])", skill_lower):
            for kw in keywords:
                pattern = re.escape(kw).replace(r"\ ", r"\s+")
                if re.search(rf"(?<![a-z0-9]){pattern}(?![a-z0-9])", content):
                    return
    # A saved skill such as "Data Analysis with Excel" or "Machine Learning
    # Basics" is rarely repeated word for word; one of its distinctive words
    # ("Excel", "Machine") is enough evidence. Generic words never count.
    distinctive = [
        word.strip(".") for word in re.findall(r"[a-z0-9+#.]+", skill_lower)
        if len(word.strip(".")) >= 3 and word.strip(".") not in _GENERIC_SKILL_WORDS
    ]
    for word in distinctive:
        if re.search(rf"(?<![a-z0-9]){re.escape(word)}(?![a-z0-9])", content):
            return
    # If the skill has no known keywords or distinctive terms, accept rather than false-reject.
    if not distinctive and not any(re.search(rf"(?<![a-z0-9]){re.escape(k)}(?![a-z0-9])", skill_lower) for k in _SKILL_RELATED_KEYWORDS):
        return
    raise ValueError("question does not explicitly assess its saved technical skill")


_GENERIC_SKILL_WORDS = frozenset((
    "and with for the using basics basic fundamentals fundamental introduction intro skills skill "
    "advanced intermediate beginner concepts concept principles development developer programming "
    "data analysis analytics analyst tools tool management design engineering engineer science "
    "systems system software application applications modeling modelling techniques technology "
    "power web core practical applied essentials"
).split())


def _validate_assumptions_and_scope(question, options, category, topic):
    """Reject stems whose answer changes with an unstated interpretation."""
    text = question.casefold()
    assumptions = _ASSUMPTION_WORDS.search(question)
    topic_text = str(topic or "").casefold()
    option_text = " ".join(str(value) for value in options.values()).casefold()

    # Deterministic topic guardrails catch common model routing mistakes before
    # an item is accepted.  They are intentionally limited to strong signals;
    # broad conceptual questions still go through the normal prompt/schema
    # checks without being rejected for a shared keyword.
    strong_signals = {
        "oop": r"\b(?:class(?:es)?|object(?:s)?|inheritance|encapsulation|polymorphism|abstraction)\b",
        "testing": r"\b(?:unit test(?:ing)?|test case|assert(?:ion)?s?|regression test|test suite|mock(?:ing)?)\b",
        "loops": r"\b(?:for loop|while loop|loop iteration|iterate(?:s|d)? over)\b",
        "variables": r"\b(?:variable declaration|assign(?:s|ed)? a variable|data type of|mutable variable)\b",
    }
    topic_family = None
    if re.search(r"\b(?:oop|object[- ]oriented|four pillars)\b", topic_text): topic_family = "oop"
    elif re.search(r"\b(?:testing|debugging)\b", topic_text): topic_family = "testing"
    elif re.search(r"\b(?:loop|loops)\b", topic_text): topic_family = "loops"
    elif re.search(r"\b(?:variable|variables|data types)\b", topic_text): topic_family = "variables"
    if topic_family:
        conflicting = [name for name, pattern in strong_signals.items() if name != topic_family and re.search(pattern, question, re.IGNORECASE)]
        if conflicting:
            raise ValueError("question content does not match its configured topic")

    if ("improve database query performance" in text or "method to improve database" in text) and not re.search(
        r"\b(?:index|search structure|partition|normaliz|denormaliz)\b", text
    ):
        raise ValueError("database-performance question needs a specified mechanism")
    if re.search(r"\bwhich database query is faster\b", text) and not assumptions:
        raise ValueError("database-performance question needs a specified mechanism")
    if re.search(r"\b(?:beats|overtakes|passes)\b", text) and (
        re.search(r"\b(?:position|rank|order|race|runner|finishes?)\b", text)
        or re.search(r"\b(?:ranking|ordering)\b", topic_text)
    ) and not re.search(
        r"\b(?:only|without|not\s+(?:also\s+)?\w+|all other|relative)\b", text
    ):
        raise ValueError("ranking question does not state which relative positions change")
    if "primary benefit" in text and not assumptions:
        raise ValueError("primary-benefit question needs a scenario or criterion")
    if "time complexity" in text and "hash table" in text and not re.search(
        r"\b(?:average|worst|best|amortized|collision|load factor)\b", text
    ):
        raise ValueError("hash-table complexity question needs a case or assumption")
    if "communicate with every other" in text and not re.search(
        r"\b(?:undirected|directed|one[- ]way|two[- ]way|pair|connection between)\b", text
    ):
        raise ValueError("connection-count question needs a directed or undirected model")
    if re.search(r"\bedges?\b", text) and re.search(r"\bgraph\b", text) and re.search(
        r"\bvertices?\b", text
    ) and not re.search(r"\b(?:complete|simple|undirected|directed|connected|tree|cycle|degree)\b", text):
        raise ValueError("graph edge question needs a specified graph structure")
    if "____" in question and re.search(r"\b(?:very|was|were|is|are)\b", text) and not assumptions:
        raise ValueError("fill-in-the-blank wording question lacks a distinguishing condition")

    # Topic labels are not enough: obvious domain signals must agree with the
    # configured topic. This catches SQL retrieval questions mislabeled as
    # graph or array questions while leaving everyday English words like
    # "Select the word..." in Verbal Ability or other categories alone.
    is_technical = str(category or "").strip().casefold() == "technical aptitude"
    sql_signal = is_technical and re.search(
        r"(?:\b(?:sql|database|relational)\b|\b(?:select|insert|update|delete|join)\b[\s\S]*\b(?:from|into|table|tables|rows?|columns?|where|inner|left|right|query)\b)",
        text,
    )
    if sql_signal and not re.search(r"\b(?:sql|database|query|relational|join|normaliz|transaction|index)\b", topic_text):
        raise ValueError("question content does not match its configured topic")

    # Verbal Ability topic matching: accept common phrasings (Antonyms:
    # opposite/antonym/contrary; Synonyms: similar/same meaning/synonym).
    # If unsure, accept instead of rejecting.
    if str(category or "").strip().casefold() == "verbal ability":
        if "antonym" in topic_text and re.search(r"\b(?:synonym|same\s+meaning|similar\s+meaning)\b", text) and not re.search(r"\b(?:opposite|antonym|contrary)\b", text):
            raise ValueError("question content does not match its configured topic")
        if "synonym" in topic_text and re.search(r"\b(?:antonym|opposite\s+in\s+meaning|opposite\s+meaning|contrary)\b", text) and not re.search(r"\b(?:similar|same\s+meaning|synonym)\b", text):
            raise ValueError("question content does not match its configured topic")
    graph_topic = re.search(r"\b(?:graph algorithms?|graph theory|graphs? traversal|graph data structures?)\b", topic_text)
    if graph_topic and not re.search(r"\b(?:graph|vertex|vertices|edge|path|travers|node)\b", text):
        raise ValueError("question content does not match its graph topic")
    if re.search(r"\barray", topic_text) and not re.search(
        r"\b(?:arrays?|lists?|indices|indexes?|elements?)\b", text
    ):
        raise ValueError("question content does not match its array topic")

    # Strong cross-domain signals must not be accepted under a different
    # saved-skill topic.  This catches the common provider drift seen in live
    # batches: a Power BI visualization question labelled Machine Learning.
    ml_topic = re.search(r"\b(?:machine learning|ml|model training|classification|regression)\b", topic_text)
    power_bi_topic = re.search(r"\b(?:power bi|data visualization|business intelligence)\b", topic_text)
    ml_signal = re.search(
        r"\b(?:machine learning|ml model|training dataset|test dataset|overfitting|classification|regression|"
        r"feature engineering|prediction|precision|recall|f1 score|clustering)\b", text,
    )
    power_bi_signal = re.search(
        r"\b(?:power bi|dashboard|slicer|dax|visualization|bar chart|line chart|report page)\b", text,
    )
    if ml_topic and power_bi_signal and not ml_signal:
        raise ValueError("question content does not match its configured topic")
    if power_bi_topic and ml_signal and not power_bi_signal:
        raise ValueError("question content does not match its configured topic")

    # A spelling polarity question must not mark a correctly spelled word as
    # the misspelling. The deterministic dictionary is intentionally small and
    # conservative; uncertain spelling items are rejected for regeneration.
    if "misspelled" in text or "incorrectly spelled" in text:
        known = {"receive", "separate", "necessary", "definitely", "accommodate", "embarrass", "occurrence", "recommend"}
        normalized = [re.sub(r"[^a-z]", "", value.casefold()) for value in options.values()]
        known_count = sum(value in known for value in normalized)
        verified = next((value for value in normalized if value in known), None)
        typo_count = sum(
            1 for value in normalized
            if verified and SequenceMatcher(None, value, verified).ratio() >= 0.65
        )
        if verified and typo_count != 1:
            raise ValueError("spelling question does not have exactly one verified misspelling")


def _validate_slot_metadata(item, slot):
    """Do not silently accept a model item for the wrong configured slot."""
    for field in ("category", "topic", "difficulty"):
        if field not in item or item[field] in (None, ""):
            continue
        actual = str(item[field]).strip()
        expected = str(slot[field]).strip()
        if actual.casefold() != expected.casefold():
            raise ValueError(f"generated {field} does not match the requested slot")
    category = str(slot.get("category") or "").strip()
    topic = str(slot.get("topic") or "").strip().casefold()
    configured = CATEGORY_PRACTICE_TOPICS.get(category)
    if configured is not None and not slot.get("source_context"):
        known = {str(name).strip().casefold() for names in configured.values() for name in names}
        if topic not in known:
            raise ValueError("generated topic is not configured for the requested category")


def normalize_question_text(text):
    """Return a stable learner-facing representation used for duplicate checks."""
    value=(text or "").replace("\r", " ").replace("\n", " ")
    value=LOCAL_SUFFIX_PATTERN.sub("",value)
    value=UUID_SUFFIX_PATTERN.sub("",value)
    value=value.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    value=re.sub(r"[^\w\s]", " ", value.casefold(), flags=re.UNICODE)
    return re.sub(r"\s+", " ", value).strip()


def content_hash(text):
    return hashlib.sha256(normalize_question_text(text).encode()).hexdigest()


def questions_are_near_duplicates(left,right,threshold=.86):
    """Detect wording and common concept paraphrases without a heavy ML dependency."""
    first,second=normalize_question_text(left),normalize_question_text(right)
    if not first or not second:return False
    if first==second:return True
    left_numbers,right_numbers=numeric_pattern(left),numeric_pattern(right)
    if left_numbers and right_numbers and left_numbers!=right_numbers:
        return False
    if SequenceMatcher(None,first,second).ratio()>=threshold:return True
    first_words={word for word in first.split() if word not in STOP_WORDS}
    second_words={word for word in second.split() if word not in STOP_WORDS}
    if first_words and second_words and len(first_words&second_words)>=4:
        if len(first_words&second_words)/min(len(first_words),len(second_words))>=.82:return True
    # A concept match means "two definitional questions about the same thing"
    # (e.g. "What is the purpose of RAM?" / "What function does RAM perform?").
    # It used to fire for any two questions that merely mentioned a keyword
    # such as "queue" or "kernel", so long scenario questions rejected each
    # other. Only treat short questions as concept duplicates.
    if len(first_words)<=CONCEPT_MAX_CONTENT_WORDS and len(second_words)<=CONCEPT_MAX_CONTENT_WORDS:
        return any(pattern.search(first) and pattern.search(second) for pattern in CONCEPT_PATTERNS.values())
    return False


def _template_text(text):
    return re.sub(r"\d+","#",normalize_question_text(text))


def _template_word(word):
    for suffix in ("ing","ed","es","s"):
        if word.endswith(suffix) and len(word)-len(suffix)>=3:return word[:-len(suffix)]
    return word


def questions_share_template(left,right):
    """The same problem with other numbers or nouns ("4 books on a shelf" / "5 books
    on a shelf"), which a learner reads as the same question. Softer than
    questions_are_near_duplicates: worth replacing, not worth failing a test over."""
    # Code questions share boilerplate, and a number series question is always worded alike.
    if any("`" in text or NUMBER_SERIES_PATTERN.search(text) for text in (left,right)):return False
    first,second=_template_text(left),_template_text(right)
    first_words={_template_word(word) for word in first.split() if word not in TEMPLATE_GENERIC_WORDS and word!="#"}
    second_words={_template_word(word) for word in second.split() if word not in TEMPLATE_GENERIC_WORDS and word!="#"}
    shared=len(first_words&second_words)
    if shared<2:return False
    if "#" in first.split() and "#" in second.split() and SequenceMatcher(None,first,second).ratio()>=TEMPLATE_RATIO:return True
    return shared>=3 and shared/min(len(first_words),len(second_words))>=TEMPLATE_WORD_OVERLAP


_LIST_MARKER_PATTERN = re.compile(
    r"(?:^|(?<=[\s:;,.]))(?:\(\s*(?:[a-z]|[ivxlcdm]+|\d+)\s*\)|\d+\s*\))"
    r"|(?:^|(?<=[\n:]))\s*\d{1,2}\s*\.(?=\s+\S)"
    r"|\b(?:statement|statements|conclusion|conclusions|assumption|assumptions|premise|premises|argument|arguments|option|step)\s*[#:-]?\s*\d+\b",
    re.IGNORECASE,
)


def numeric_pattern(text):
    """Return a stable multiset of typed numeric values used by a question."""
    cleaned = _LIST_MARKER_PATTERN.sub(" ", text or "")
    values=[]
    for match in NUMBER_PATTERN.finditer(cleaned):
        raw=match.group("number").replace(",","")
        try:
            number=format(Decimal(raw).normalize(),"f")
        except InvalidOperation:
            number=raw
        if number in {"-0","-0.0"}:number="0"
        kind="percent" if match.group("percent") else "number"
        values.append(f"{kind}:{number}")
    return sorted(values)


def structural_hash(text,category,topic):
    """Fingerprint a numeric scenario without conflating unrelated categories/topics."""
    cat_lower = (category or "").casefold().strip()
    topic_lower = (topic or "").casefold().strip()
    if cat_lower == "logical reasoning" and re.search(
        r"\b(?:statements?|syllogism|logically\s+valid)\b|\b(?:all|some|no)\s+\w+\s+(?:are|is)\s+\w+",
        text or "",
        re.IGNORECASE,
    ):
        return None
    numbers=numeric_pattern(text)
    if len(numbers)<2:return None
    signature="|".join((cat_lower,topic_lower,*numbers))
    return hashlib.sha256(signature.encode()).hexdigest()


def _normalized_words(value):
    return re.sub(r"[^\w]+", " ", value.casefold(), flags=re.UNICODE).strip()


def _states_correct_answer(explanation, option_text, answer_key):
    """Accept the option text itself or an explicit, matching option conclusion."""
    conclusion = explanation[-180:]
    explicit_correct_option=re.search(r"\b(?:option|choice)\s*([A-D])\s+is\s+correct\b",conclusion,re.IGNORECASE)
    if explicit_correct_option:return explicit_correct_option.group(1).upper()==answer_key
    # Treat A-D as an answer key only when it is the complete conclusion.
    # Values such as "A stack" and "C++" are option text, not bare keys.
    normalized_option = _normalized_words(option_text)
    explicit_key = re.search(
        r"\b(?:answer|correct\s+(?:answer|option|choice))\s*(?:is|=|:)?\s*(?:option\s*)?([A-D])\s*[.!]?\s*$",
        conclusion,re.IGNORECASE,
    )
    if explicit_key:
        concluded=explicit_key.group(1).upper()
        # Seating/ordering puzzles often label entities A-D as the option
        # *content* itself (e.g. correct_answer="B", options={"B": "A", ...}
        # -- "the answer is entity A"). A bare trailing letter is then the
        # concluded entity, not a selected option key, so it must be checked
        # against the option's own single-letter text, not just answer_key.
        if len(normalized_option)==1 and normalized_option in "abcd":
            return concluded==normalized_option.upper() or concluded==answer_key
        return concluded==answer_key
    normalized_explanation = _normalized_words(explanation)
    if normalized_option and re.search(rf"(?<!\w){re.escape(normalized_option)}(?!\w)", normalized_explanation):
        return True
    option_words=[word for word in normalized_option.split() if len(word)>=3 and word not in {"the","and","for","with","from","that","this","none"}]
    explanation_words=set(normalized_explanation.split())
    if option_words and len(set(option_words)&explanation_words)>=max(1,(len(set(option_words))+2)//3):return True
    acronym="".join(word[0] for word in option_words)
    if 2<=len(acronym)<=8 and re.search(rf"(?<!\w){re.escape(acronym)}(?!\w)",normalized_explanation):return True
    cue = re.search(r"\b(?:answer|correct\s+(?:answer|option|choice)|therefore|thus|hence|so)\b",conclusion,re.IGNORECASE)
    if not cue:return False
    option_numbers=set(re.findall(r"-?\d+(?:[.,]\d+)?%?",option_text))
    conclusion_numbers=set(re.findall(r"-?\d+(?:[.,]\d+)?%?",conclusion))
    if option_numbers:return option_numbers.issubset(conclusion_numbers)
    return True


def _has_redundant_repetition(explanation):
    """Catch repeated recalculations without trying to solve the question."""
    segments = [
        re.sub(r"^(?:step\s*)?\d+\s*[:.)-]\s*", "", part, flags=re.IGNORECASE).strip()
        for part in re.split(r"(?<=[.!?])\s+|(?=\bStep\s+\d+\s*:)", explanation, flags=re.IGNORECASE)
    ]
    segments = [segment for segment in segments if segment]
    normalized_segments = [_normalized_words(segment) for segment in segments]
    if any(count >= 3 for phrase, count in Counter(normalized_segments).items() if len(phrase) >= 12):
        return True

    words = _normalized_words(explanation).split()
    repeated_phrases = Counter(tuple(words[index:index + 5]) for index in range(max(0, len(words) - 4)))
    return any(count >= 3 for count in repeated_phrases.values())


def _has_self_correction(explanation):
    return bool(re.search(
        r"\b(?:however|on second thought|actual calculation|precise calculation|not (?:among|one of) the options|closest (?:given )?option|recalculat(?:e|ed|ing))\b",
        explanation,
        re.IGNORECASE,
    ))


_NUM=r"-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?"
# (left-operand pattern, right-operand pattern, op) for each supported phrasing,
# in the order (a, b) -> a OP b as written. Symbols and "plus/minus/..." read
# left-to-right; the imperative/passive forms ("Subtract A from B", "B minus
# A" said as "A subtracted from B") reorder the operands to match.
_ARITHMETIC_PATTERNS=(
    (re.compile(rf"({_NUM})\s*%\s*of\s*({_NUM})",re.IGNORECASE),lambda a,b:a/100*b),
    (re.compile(rf"({_NUM})\s*[+]\s*({_NUM})"),lambda a,b:a+b),
    (re.compile(rf"({_NUM})\s*plus\s*({_NUM})",re.IGNORECASE),lambda a,b:a+b),
    (re.compile(rf"({_NUM})\s*added\s+to\s*({_NUM})",re.IGNORECASE),lambda a,b:a+b),
    (re.compile(rf"add\s*({_NUM})\s*to\s*({_NUM})",re.IGNORECASE),lambda a,b:a+b),
    (re.compile(rf"({_NUM})\s*[-−]\s*({_NUM})"),lambda a,b:a-b),
    (re.compile(rf"({_NUM})\s*minus\s*({_NUM})",re.IGNORECASE),lambda a,b:a-b),
    (re.compile(rf"({_NUM})\s*subtracted\s+from\s*({_NUM})",re.IGNORECASE),lambda a,b:b-a),
    (re.compile(rf"subtract\s*({_NUM})\s*from\s*({_NUM})",re.IGNORECASE),lambda a,b:b-a),
    (re.compile(rf"({_NUM})\s*[*×xX]\s*({_NUM})"),lambda a,b:a*b),
    (re.compile(rf"({_NUM})\s*times\s*({_NUM})",re.IGNORECASE),lambda a,b:a*b),
    (re.compile(rf"({_NUM})\s*multiplied\s+by\s*({_NUM})",re.IGNORECASE),lambda a,b:a*b),
    (re.compile(rf"multiply\s*({_NUM})\s*by\s*({_NUM})",re.IGNORECASE),lambda a,b:a*b),
    (re.compile(rf"({_NUM})\s*[/÷]\s*({_NUM})"),lambda a,b:a/b if b else None),
    (re.compile(rf"({_NUM})\s*divided\s+by\s*({_NUM})",re.IGNORECASE),lambda a,b:a/b if b else None),
    (re.compile(rf"divide\s*({_NUM})\s*by\s*({_NUM})",re.IGNORECASE),lambda a,b:a/b if b else None),
)


def _derived_numbers(text):
    """Numbers actually reachable by evaluating the arithmetic written in
    `text` (e.g. `250 - 50` or the imperative `Subtract 50 from 250` both
    yield 200), in the same `numeric_pattern` format ("number:200").

    Real model output often narrates its last step in words instead of
    digits ("Subtract 50 from 250. Answer = 200") and never repeats the
    literal result before the answer line. Evaluating what the words say
    confirms that specific result was actually derived -- unlike merely
    checking that *some* calculation appears somewhere, this can't be
    fooled by an unrelated computation elsewhere in the explanation.
    """
    results=set()
    for pattern,op in _ARITHMETIC_PATTERNS:
        for match in pattern.finditer(text):
            try:
                a,b=(Decimal(group.replace(",","")) for group in match.groups())
                value=op(a,b)
            except (InvalidOperation,ZeroDivisionError):
                continue
            if value is None:continue
            results.add(f"number:{format(value.normalize(),'f')}")
    return results


_LOOSE_NUMBER=re.compile(
    r"(?<![\w.])(?P<number>-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?:\s*%|[A-Za-z°²³]{1,6}(?![A-Za-z]))?"
)


def _plain_numbers(text):
    """Numeric values in `text` ignoring type: "40m", "40 m", "40" and "40%" all
    give "40". Used only to decide whether an answer's value was derived, where
    a unit or percent sign written on the option but not in the working
    (or the reverse) must not make a correct derivation look wrong."""
    values=set()
    for match in _LOOSE_NUMBER.finditer(text or ""):
        try:
            number=Decimal(match.group("number").replace(",",""))
        except InvalidOperation:
            continue
        values.add(format(number.normalize(),"f"))
    return values


def _has_matching_math_conclusion(explanation, option_text):
    steps=list(re.finditer(r"\bStep\s+\d+\s*:",explanation,re.IGNORECASE))
    if len(steps)<2:return False
    final_step=explanation[steps[-1].start():]
    # OpenAI follows the requested "Answer = …" format most of the time, but
    # a mathematically sound final step can also say "Therefore, the answer
    # is …" or "Thus, the correct answer is …".  Accept those equivalent
    # endings while still requiring the exact selected option and an earlier
    # derivation of its value.
    match=re.search(
        r"\b(?:answer|correct\s+answer|therefore|thus|hence|so)\b\s*(?:,?\s*(?:the\s+)?(?:correct\s+)?answer)?\s*(?:=|:|is)?\s*(.+?)\s*[.!]?$",
        final_step,
        re.IGNORECASE,
    )
    if not match:return False
    normalized_answer=_normalized_words(match.group(1))
    normalized_option=_normalized_words(option_text)
    if not (normalized_option and re.search(rf"(?<!\w){re.escape(normalized_option)}(?!\w)",normalized_answer)):return False
    # The model may put the last calculation immediately before "Answer ="
    # in the same numbered step. That is still a real derivation, so include
    # the part of the final step before the answer marker. Normalize numeric
    # formatting as well (for example, 1,250 and 1250 are the same value).
    preceding_steps=explanation[:steps[-1].start()]
    derivation_text=f"{preceding_steps} {final_step[:match.start()]}"
    option_numbers=set(numeric_pattern(option_text))
    known_numbers=set(numeric_pattern(derivation_text))|_derived_numbers(derivation_text)
    if option_numbers and option_numbers.issubset(known_numbers):return True
    option_values=_plain_numbers(option_text)
    if option_values:
        known_values={value.split(":",1)[1] for value in known_numbers}|_plain_numbers(derivation_text)
        return option_values.issubset(known_values)
    return bool(re.search(rf"(?<!\w){re.escape(normalized_option)}(?!\w)",_normalized_words(derivation_text)))


def _eval_arithmetic_ast(node):
    if isinstance(node, ast.Expression):
        return _eval_arithmetic_ast(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return Decimal(str(node.value))
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        operand = _eval_arithmetic_ast(node.operand)
        return operand if isinstance(node.op, ast.UAdd) else -operand
    if isinstance(node, ast.BinOp):
        left = _eval_arithmetic_ast(node.left)
        right = _eval_arithmetic_ast(node.right)
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        if isinstance(node.op, ast.Mult):
            return left * right
        if isinstance(node.op, ast.Div):
            if right == 0:
                raise ZeroDivisionError
            return left / right
        if isinstance(node.op, ast.FloorDiv):
            if right == 0:
                raise ZeroDivisionError
            return left // right
        if isinstance(node.op, ast.Mod):
            if right == 0:
                raise ZeroDivisionError
            return left % right
    raise ValueError("unsupported arithmetic node")


def _question_arithmetic_result(question):
    """Solve the small, explicit arithmetic stems commonly produced for MCQs.

    This is deliberately conservative: returning ``None`` means the stem is
    left to the normal explanation and model validation rather than guessed by
    the application.
    """
    text = str(question or "")
    if re.search(r"[\(\)\^²³]|\*\*", text) or re.search(r"\bmeans\b", text, re.IGNORECASE):
        return None
    expr_match = re.search(r"(?<![\w.])(-?\d+(?:\.\d+)?(?:\s*(?://|[+\-*/%])\s*-?\d+(?:\.\d+)?)+)(?![\w.])", text)
    if expr_match:
        expr = expr_match.group(1)
        if "//" in expr or "%" in expr or len(re.findall(r"//|[+\-*/%]", expr)) > 1:
            try:
                return _eval_arithmetic_ast(ast.parse(expr, mode="eval")).normalize()
            except (SyntaxError, ValueError, InvalidOperation, ZeroDivisionError):
                return None
    number = r"(-?\d+(?:\.\d+)?)"
    patterns = (
        (rf"{number}\s*%\s*of\s*{number}", lambda a, b: a / 100 * b),
        (rf"{number}\s*\+\s*{number}", lambda a, b: a + b),
        (rf"{number}\s+plus\s+{number}", lambda a, b: a + b),
        (rf"{number}\s*-\s*{number}", lambda a, b: a - b),
        (rf"{number}\s+minus\s+{number}", lambda a, b: a - b),
        (rf"subtract\s+{number}\s+from\s+{number}", lambda a, b: b - a),
        (rf"{number}\s+times\s+{number}", lambda a, b: a * b),
        (rf"{number}\s*[x×]\s*{number}(?!\s*(?:matrix|matrices|grid|grids|table|tables|board|boards|array|arrays|square|cube|box|pixel|pixels)\b)", lambda a, b: a * b),
        (rf"{number}\s+divided\s+by\s+{number}", lambda a, b: a / b if b else None),
    )
    for pattern, operation in patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if not match:
            continue
        try:
            value = operation(Decimal(match.group(1)), Decimal(match.group(2)))
        except (InvalidOperation, ZeroDivisionError):
            return None
        if value is not None:
            return value.normalize()
    return None


def _validate_explicit_arithmetic_answer(question, options, answer):
    text = str(question or "")
    if re.search(r"\b(?:results|values)\s+of\b", text, re.IGNORECASE):
        return
    if re.search(r"(?:\d|//|%)\s+and\s+(?:-?\d|\w+\s*(?://|[+\-*/%]))", text, re.IGNORECASE):
        return
    answer_text = str(options.get(answer, ""))
    if len(re.findall(r"(?<![\w.])-?\d+(?:\.\d+)?(?![\w.])", answer_text)) > 1:
        return
    expected = _question_arithmetic_result(question)
    if expected is None:
        return
    matching = []
    for key, value in options.items():
        candidate = re.search(r"(?<![\w.])-?\d+(?:\.\d+)?(?![\w.])", str(value))
        if not candidate:
            continue
        try:
            if Decimal(candidate.group()).normalize() == expected:
                matching.append(key)
        except InvalidOperation:
            continue
    # A stem with exactly one numeric option has an independently verifiable
    # key. Reject both wrong keys and ambiguous duplicate numeric answers.
    if not matching:
        raise ValueError("question has no option matching its calculable result")
    if len(matching) == 1 and matching[0] != answer:
        raise ValueError("answer key does not match the calculable question result")
    if len(matching) > 1:
        raise ValueError("question has multiple options matching its calculable result")


def _is_terminating_fraction(fraction):
    den = abs(fraction.denominator)
    while den % 2 == 0:
        den //= 2
    while den % 5 == 0:
        den //= 5
    return den == 1


def _validate_terminating_decimal_answer(question, options, answer):
    """Ensure terminating/non-terminating fraction MCQs have one unique valid option."""
    text = str(question or "")
    if not re.search(r"\bterminat\w*\b", text, re.IGNORECASE) or not re.search(r"\bdecimal\b", text, re.IGNORECASE):
        return
    parsed = {}
    for key, value in options.items():
        match = re.fullmatch(r"\s*([-+]?\d+)\s*/\s*(-?\d+)\s*", str(value or ""))
        if not match:
            return
        den = int(match.group(2))
        if den == 0:
            return
        parsed[key] = Fraction(int(match.group(1)), den)
    if len(parsed) != len(options):
        return
    asks_non_terminating = bool(
        re.search(
            r"\b(?:non[-\s]?terminating|not\s+terminat\w*|does\s+not\s+terminat\w*|doesn't\s+terminat\w*|repeating|recurring)\b",
            text,
            re.IGNORECASE,
        )
    )
    matching = [
        key for key, frac in parsed.items()
        if (_is_terminating_fraction(frac) if not asks_non_terminating else not _is_terminating_fraction(frac))
    ]
    if len(matching) != 1:
        raise ValueError("terminating decimal question does not have a unique valid fraction option")
    if matching[0] != answer:
        raise ValueError("answer key does not match the terminating decimal fraction")


_CARDINAL_DIRECTIONS = ("north", "east", "south", "west")
_CARDINAL_START = re.compile(r"\b(?:facing|faces)\s+(north|east|south|west)\b", re.IGNORECASE)
_CARDINAL_TURN = re.compile(
    r"\bturns?\s+(?:by\s+)?(?P<degrees>\d{1,3})\s*(?:°|degrees?)\s+"
    r"(?:to\s+)?(?:(?:his|her|their)\s+)?(?P<side>left|right)\b",
    re.IGNORECASE,
)
_CARDINAL_CHAINED_TURN = re.compile(
    r"\b(?:and\s+)?then\s+(?:by\s+)?(?P<degrees>\d{1,3})\s*(?:°|degrees?)\s+"
    r"(?:to\s+)?(?:(?:his|her|their)\s+)?(?P<side>left|right)\b",
    re.IGNORECASE,
)
_CARDINAL_CHAINED_CLAUSE = re.compile(r"\b(?:and\s+)?then\s+\d{1,3}\s*(?:°|degrees?)\b", re.IGNORECASE)


def _validate_cardinal_direction_answer(question, options, answer, slot):
    """Check only explicit right-angle turns between the four cardinal points."""
    if slot.get("category") != "Logical Reasoning" or "direction" not in str(slot.get("topic", "")).casefold():
        return
    start = _CARDINAL_START.search(question or "")
    turns = list(_CARDINAL_TURN.finditer(question or ""))
    chained_turns = list(_CARDINAL_CHAINED_TURN.finditer(question or ""))
    if not start or not turns:
        return
    # Do not interpret a partially parsed route or non-cardinal rotation.
    explicit_turn_count = len(re.findall(r"\bturn\w*\b", question, re.IGNORECASE))
    if explicit_turn_count != len(turns) or len(_CARDINAL_CHAINED_CLAUSE.findall(question)) != len(chained_turns):
        return
    degrees = []
    for match in (*turns, *chained_turns):
        value = int(match.group("degrees"))
        if value % 90 or value > 360:
            return
        degrees.append((value // 90) * (1 if match.group("side").casefold() == "right" else -1))
    normalized_options = {key: str(value).strip().casefold() for key, value in options.items()}
    if set(normalized_options.values()) != set(_CARDINAL_DIRECTIONS):
        return
    direction_index = _CARDINAL_DIRECTIONS.index(start.group(1).casefold())
    direction_index = (direction_index + sum(degrees)) % 4
    expected_direction = _CARDINAL_DIRECTIONS[direction_index]
    expected_key = next(key for key, value in normalized_options.items() if value == expected_direction)
    if answer != expected_key:
        raise ValueError("answer key does not match the stated cardinal-direction turns")


_TWO_SET_COUNTS = re.compile(
    r"\b(?P<first>\d+)\s+(?P<verb>passed|like|prefer)\s+(?P<label_a>[a-z][a-z -]*?),\s*"
    r"(?P<second>\d+)\s+(?P=verb)\s+(?P<label_b>[a-z][a-z -]*?),\s*and\s*"
    r"(?P<both>\d+)\s+(?P=verb)\s+both\b",
    re.IGNORECASE,
)
_SIMPLE_COUNT_OPTION = re.compile(
    r"\s*(?:[$₹]\s*)?(?P<value>\d[\d,]*(?:\.\d+)?)\s*(?:students?|people|participants?)?\s*",
    re.IGNORECASE,
)


def _validate_two_set_union_answer(question, options, answer, slot):
    """Verify a fully stated two-set union; leave other data questions alone."""
    if slot.get("category") not in {"Quantitative Aptitude", "Analytical Reasoning"}:
        return
    if not re.search(r"\b(?:at least one|either)\b", question or "", re.IGNORECASE):
        return
    match = _TWO_SET_COUNTS.search(question or "")
    if not match or match.group("label_a").strip().casefold() == match.group("label_b").strip().casefold():
        return
    first, second, both = (int(match.group(key)) for key in ("first", "second", "both"))
    if both > min(first, second):
        raise ValueError("question contains inconsistent two-set counts")
    expected = first + second - both
    numeric_options = {}
    for key, value in options.items():
        numeric = _SIMPLE_COUNT_OPTION.fullmatch(str(value))
        if not numeric:
            return
        try:
            numeric_options[key] = Decimal(numeric.group("value").replace(",", ""))
        except InvalidOperation:
            return
    matching = [key for key, value in numeric_options.items() if value == expected]
    if len(matching) != 1:
        raise ValueError("two-set data question does not have exactly one option matching its result")
    if matching[0] != answer:
        raise ValueError("answer key does not match the calculable two-set result")


_JAVA_MAIN_CLASS = re.compile(
    r"\A\s*public\s+class\s+[A-Za-z_$][\w$]*\s*\{\s*"
    r"public\s+static\s+void\s+main\s*\(\s*String\s*\[\s*\]\s*[A-Za-z_$][\w$]*\s*\)\s*\{"
    r"(?P<body>[\s\S]*?)\}\s*\}\s*\Z"
)
_JAVA_INT_DECLARATION = re.compile(r"\s*int\s+([A-Za-z_$][\w$]*)\s*=\s*([+-]?\d+)\s*;", re.ASCII)
_JAVA_PRINT = re.compile(r"\s*System\.out\.println\s*\((?P<expression>[\s\S]*?)\)\s*;\s*\Z")
_JAVA_ARITHMETIC_CHARS = re.compile(r"[A-Za-z0-9_\s()+*/-]+\Z")
_JAVA_TRAILING_OPERATOR = re.compile(r"(?:[+*/-]|\()\s*\Z")
_JAVA_OUTPUT_QUESTION = re.compile(
    r"\bwhat\s+(?:does|will)\s+(?:this|the)\s+(?:java\s+)?program\s+print\b|"
    r"\bwhat\s+is\s+the\s+output\s+of\s+(?:this|the)\s+(?:java\s+)?program\b",
    re.IGNORECASE,
)


def _evaluate_java_integer_node(node, variables):
    if isinstance(node, ast.Expression):
        return _evaluate_java_integer_node(node.body, variables)
    if isinstance(node, ast.Constant) and isinstance(node.value, int) and not isinstance(node.value, bool):
        return node.value
    if isinstance(node, ast.Name) and node.id in variables:
        return variables[node.id]
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        value = _evaluate_java_integer_node(node.operand, variables)
        return value if isinstance(node.op, ast.UAdd) else -value
    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Sub, ast.Mult)):
        left = _evaluate_java_integer_node(node.left, variables)
        right = _evaluate_java_integer_node(node.right, variables)
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        return left * right
    raise ValueError("unsupported Java integer expression")


def _simple_java_printed_integer(code):
    """Evaluate one small, side-effect-free Java int program; return None if out of scope."""
    wrapped = _JAVA_MAIN_CLASS.fullmatch(code or "")
    if not wrapped:
        return None
    body = wrapped.group("body")
    variables = {}
    while True:
        declaration = _JAVA_INT_DECLARATION.match(body)
        if not declaration:
            break
        name, value = declaration.groups()
        if name in variables:
            return None
        variables[name] = int(value)
        body = body[declaration.end():]
    printed = _JAVA_PRINT.fullmatch(body)
    if not printed:
        return None
    expression = printed.group("expression").strip()
    try:
        parsed = ast.parse(expression, mode="eval")
    except SyntaxError as exc:
        if _JAVA_ARITHMETIC_CHARS.fullmatch(expression) and (
            _JAVA_TRAILING_OPERATOR.search(expression)
            or expression.count("(") > expression.count(")")
        ):
            raise ValueError("Java output question contains an incomplete integer expression") from exc
        return None
    try:
        return _evaluate_java_integer_node(parsed, variables)
    except ValueError:
        return None


def _validate_coding_decoding_answer(question, options, answer, explanation, slot):
    """Verify common Coding-Decoding schemes when an explicit example is given.

    Unknown or custom coding schemes are accepted without false positives.
    """
    topic_lower = str(slot.get("topic") or "").casefold()
    text = str(question or "")
    if slot.get("category") != "Logical Reasoning":
        return
    if "coding" not in topic_lower and not re.search(r"\b(?:coded?|encoded?|cipher)\b", text, re.IGNORECASE):
        return
    expl_lower = str(explanation or "").casefold()
    text_lower = text.casefold()
    claims_opposite = bool(re.search(r"\bopposite\b|a\s*[↔<->]+\s*z|reversing the alphabet", text_lower + " " + expl_lower))
    claims_positions = bool(re.search(r"position(?:s)? in the alphabet|alphabet(?:ic)? position|\ba\s*=\s*1\b", text_lower + " " + expl_lower))
    claims_shift = bool(re.search(r"\bshift(?:ed)?\s+(?:forward|back(?:ward)?|by\s+\d+|by\s+the\s+same)", text_lower + " " + expl_lower))

    example_match = re.search(
        r"['\"](?P<src>[A-Za-z]{2,}(?:\s+[A-Za-z]{2,})*)['\"]\s*(?:is\s+(?:coded|encoded|written)\s+as|becomes|->|→)\s*['\"](?P<dst>[A-Za-z0-9-]{2,}(?:\s+[A-Za-z0-9-]{2,})*)['\"]",
        text,
        re.IGNORECASE,
    )
    query_match = re.search(
        r"(?:how\s+is|what\s+is\s+the\s+(?:coded\s+form|code)\s+(?:of|for)(?:\s+the\s+word)?|coded\s+as\s+what\s+for)\s+['\"](?P<q>[A-Za-z]{2,}(?:\s+[A-Za-z]{2,})*)['\"]",
        text,
        re.IGNORECASE,
    )
    if not example_match:
        # Handle reverse Atbash stems without an explicit word->word example (e.g. 'GSV XLWV' with A<->Z).
        if claims_opposite:
            coded_phrase = re.search(r"(?:coded|encoded)\s+(?:phrase|word)\s+['\"]([A-Za-z]{2,}(?:\s+[A-Za-z]{2,})*)['\"]", text, re.IGNORECASE)
            if coded_phrase and re.search(r"\boriginal\s+(?:phrase|word)\b", text, re.IGNORECASE):
                src_phrase = coded_phrase.group(1).upper()
                expected = "".join(chr(90 - (ord(ch) - 65)) if "A" <= ch <= "Z" else ch for ch in src_phrase)
                if options[answer].strip().casefold() != expected.casefold():
                    raise ValueError("coding-decoding answer does not match opposite-letter decoding")
        return

    src_raw = example_match.group("src").upper()
    dst_raw = example_match.group("dst").upper()
    src_letters = re.sub(r"[^A-Z]", "", src_raw)
    dst_letters = re.sub(r"[^A-Z]", "", dst_raw)
    expected = None

    if dst_raw.replace("-", "").isdigit() and src_letters:
        expected_parts = [str(ord(ch) - 64) for ch in src_letters]
        if "-" in dst_raw:
            if dst_raw.split("-") == expected_parts:
                if query_match:
                    q_letters = re.sub(r"[^A-Z]", "", query_match.group("q").upper())
                    expected = "-".join(str(ord(ch) - 64) for ch in q_letters)
            elif claims_positions:
                raise ValueError("coding-decoding example is inconsistent with alphabet-position scheme")
        else:
            if dst_raw == "".join(expected_parts):
                if query_match:
                    q_letters = re.sub(r"[^A-Z]", "", query_match.group("q").upper())
                    expected = "".join(str(ord(ch) - 64) for ch in q_letters)
            elif claims_positions or (options[answer].strip().isdigit() and len(src_letters) >= 2):
                raise ValueError("coding-decoding example is inconsistent with alphabet-position scheme")
    elif src_letters and dst_letters and len(src_letters) == len(dst_letters):
        shifts = {(ord(d) - ord(s)) % 26 for s, d in zip(src_letters, dst_letters)}
        is_opposite = all((ord(s) - 65) + (ord(d) - 65) == 25 for s, d in zip(src_letters, dst_letters))
        is_reversed = src_letters[::-1] == dst_letters
        if len(shifts) == 1 and next(iter(shifts)) != 0:
            shift = next(iter(shifts))
            if query_match:
                q_raw = query_match.group("q").upper()
                expected = "".join(chr((ord(ch) - 65 + shift) % 26 + 65) if "A" <= ch <= "Z" else ch for ch in q_raw)
        elif is_opposite:
            if query_match:
                q_raw = query_match.group("q").upper()
                expected = "".join(chr(90 - (ord(ch) - 65)) if "A" <= ch <= "Z" else ch for ch in q_raw)
        elif is_reversed:
            if query_match:
                expected = query_match.group("q").upper()[::-1]
        else:
            if claims_opposite:
                raise ValueError("coding-decoding example is inconsistent with opposite-letter scheme")
            if claims_shift:
                raise ValueError("coding-decoding example is inconsistent with fixed shift scheme")

    if expected is not None and options[answer].strip().casefold() != expected.casefold():
        raise ValueError("coding-decoding answer does not match the example scheme")


def _validate_simple_java_output(question, options, answer, slot):
    """Check only canonical Java main methods that print a supported integer expression."""
    if slot.get("category") != "Technical Aptitude" or str(slot.get("technical_language") or "").casefold() != "java":
        return
    if not _JAVA_OUTPUT_QUESTION.search(question or ""):
        return
    blocks = re.findall(r"```java[ \t]*\n([\s\S]*?)\n?```", question or "")
    if len(blocks) != 1:
        return
    expected = _simple_java_printed_integer(blocks[0])
    if expected is None:
        return
    numeric_keys = {}
    for key, value in options.items():
        normalized = str(value).strip()
        if re.fullmatch(r"(?:compilation\s+error|compile\s+error)", normalized, re.IGNORECASE):
            continue
        if not re.fullmatch(r"[+-]?\d+", normalized):
            return
        numeric_keys[key] = int(normalized)
    matching = [key for key, value in numeric_keys.items() if value == expected]
    if len(matching) != 1:
        raise ValueError("Java output does not have exactly one matching option")
    if matching[0] != answer:
        raise ValueError("answer key does not match the simple Java program output")


_RAM_ACTIVE_DATA_QUESTION = re.compile(
    r"\bwhich component temporarily stores (?:the )?data (?:that|which) the cpu is "
    r"(?:currently|actively) using\b",
    re.IGNORECASE,
)
_RAM_OPTION_NAMES = frozenset({"ram", "random access memory", "ram random access memory"})


def _validate_known_computer_fact(question, options, answer, slot):
    """Check one tightly phrased, unambiguous RAM fact; skip other computer items."""
    if slot.get("category") != "Computer Fundamentals" or not _RAM_ACTIVE_DATA_QUESTION.search(question or ""):
        return
    correct_keys = [key for key, value in options.items() if _normalized_words(value) in _RAM_OPTION_NAMES]
    # Without a recognizable RAM option, do not infer how an unfamiliar choice maps to it.
    if not correct_keys:
        return
    if any(re.search(r"\b(?:cache|registers?)\b", str(value), re.IGNORECASE)
           for key, value in options.items() if key not in correct_keys):
        return
    if len(correct_keys) != 1:
        raise ValueError("computer fact has overlapping RAM answer options")
    if answer != correct_keys[0]:
        raise ValueError("answer key does not match the verified RAM fact")


_PARTNERSHIP_INVESTMENT = re.compile(
    r"\binvest(?:s|ed)?\s+(?:₹|\$)?\s*(?P<amount>\d[\d,]*(?:\.\d+)?)\s+"
    r"(?:for\s+)?(?P<months>\d+(?:\.\d+)?)\s+months?\b",
    re.IGNORECASE,
)
_ARITHMETIC_EQUATION = re.compile(
    r"(?P<expression>(?:[₹$]\s*)?[\d(][\d₹$%,.\s()+\-*/×÷]*?)\s*=\s*"
    r"(?:₹|\$)?\s*(?P<result>-?\d[\d,]*(?:\.\d+)?)(?![\d.,])\s*(?P<percent>%?)(?!\s*(?:[+\-*/×÷^]|remainder\b|rem\b))"
)


def _decimal_value(text):
    cleaned = re.sub(r"[₹$,%\s]", "", str(text)).replace(",", "")
    return Decimal(cleaned)


def _evaluate_arithmetic_node(node):
    if isinstance(node, ast.Expression):
        return _evaluate_arithmetic_node(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return Decimal(str(node.value))
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        value = _evaluate_arithmetic_node(node.operand)
        return value if isinstance(node.op, ast.UAdd) else -value
    if isinstance(node, ast.BinOp):
        left = _evaluate_arithmetic_node(node.left)
        right = _evaluate_arithmetic_node(node.right)
        if isinstance(node.op, ast.Add): return left + right
        if isinstance(node.op, ast.Sub): return left - right
        if isinstance(node.op, ast.Mult): return left * right
        if isinstance(node.op, ast.Div) and right: return left / right
    raise ValueError("unsupported arithmetic expression")


def _evaluate_arithmetic_expression(expression):
    normalized = re.sub(r"[₹$,%\s]", "", expression).replace(",", "").replace("×", "*").replace("÷", "/")
    try:
        return _evaluate_arithmetic_node(ast.parse(normalized, mode="eval"))
    except (SyntaxError, DivisionByZero, InvalidOperation, ZeroDivisionError, ValueError):
        return None


def _rounds_to(value, displayed):
    places = max(0, -displayed.as_tuple().exponent)
    try:
        return value.quantize(Decimal(1).scaleb(-places)) == displayed
    except InvalidOperation:
        return value == displayed


def _validate_partnership_answer(question, options, answer):
    investments = list(_PARTNERSHIP_INVESTMENT.finditer(question or ""))
    profit_match = re.search(
        r"\b(?:total\s+)?profit\s+(?:is|of|=)\s*(?:₹|\$)?\s*(\d[\d,]*(?:\.\d+)?)",
        question or "", re.IGNORECASE,
    )
    if len(investments) < 2 or not profit_match:
        return
    try:
        first = _decimal_value(investments[0].group("amount")) * _decimal_value(investments[0].group("months"))
        second = _decimal_value(investments[1].group("amount")) * _decimal_value(investments[1].group("months"))
        expected = first / (first + second) * _decimal_value(profit_match.group(1))
        selected = _decimal_value(options[answer])
    except (DivisionByZero, InvalidOperation, ZeroDivisionError):
        return
    if not _rounds_to(expected, selected):
        raise ValueError("answer key does not match the calculable partnership profit share")


def _validate_explanation_arithmetic(explanation, options, answer):
    """Reject shown arithmetic that is internally wrong or conflicts with its final answer."""
    equations = []
    for match in _ARITHMETIC_EQUATION.finditer(explanation or ""):
        expression = match.group("expression").replace("×", "*").replace("÷", "/")
        if not match.group("percent"):
            expression = re.sub(r"(\d+(?:\.\d+)?)\s*%", r"(\1/100)", expression)
        # Ignore labels/ordinary prose that the permissive capture may include.
        if not re.search(r"[+*/×÷]|\s-\s", expression):
            continue
        calculated = _evaluate_arithmetic_expression(expression)
        if calculated is None:
            continue
        try:
            stated = _decimal_value(match.group("result"))
        except InvalidOperation:
            continue
        if not _rounds_to(calculated, stated):
            raise ValueError("explanation contains an arithmetically inconsistent calculation")
        equations.append((match, calculated))

    if not equations:
        return
    last_match, result = equations[-1]
    tail = (explanation or "")[last_match.end():]
    # Compare only when the displayed equation is the stated final calculation;
    # intermediate computations (for example, finding a percentage before
    # subtracting it) are allowed to differ from the answer.
    final_answer = re.match(
        r"\s*[.!]?\s*(?:Step\s+\d+\s*:\s*)?(?:Answer|correct\s+answer)\s*(?:=|:|is)\s*(?:₹|\$)?\s*(-?\d[\d,]*(?:\.\d+)?)\s*(%?)\s*[.!]?\s*$",
        tail, re.IGNORECASE,
    )
    if not final_answer:
        return
    try:
        selected = _decimal_value(options[answer])
        displayed_answer = _decimal_value(final_answer.group(1))
    except InvalidOperation:
        return
    if not _rounds_to(result, selected) or not _rounds_to(result, displayed_answer):
        raise ValueError("explanation calculation does not match the selected answer")


_INEQUALITY = re.compile(
    r"(?<![A-Za-z0-9])([A-Z])\s*(>=|<=|>|<|=|is\s+greater\s+than|is\s+less\s+than|equals?)\s*([A-Z])(?![A-Za-z0-9])",
    re.IGNORECASE,
)

_CATEGORICAL_UNDETERMINED_SYLLOGISM = re.compile(
    r"\s*all\s+(?P<subject>[^,.!?;]+?)\s+are\s+(?P<middle>[^,.!?;]+?)\.\s*"
    r"some\s+(?P<middle_2>[^,.!?;]+?)\s+are\s+not\s+(?P<predicate>[^,.!?;]+?)\.\s*"
    r"therefore,?\s+some\s+(?P<subject_2>[^,.!?;]+?)\s+are\s+not\s+(?P<predicate_2>[^,.!?;]+?)\.\s*"
    r"is\s+this\s+conclusion\s+valid\?\s*",
    re.IGNORECASE,
)


def _deterministic_syllogism_answer(question, slot):
    """Verify one narrowly defined categorical inference with an exhaustive counterexample rule."""
    if slot.get("category") != "Logical Reasoning" or "syllogism" not in str(slot.get("topic", "")).casefold():
        return None
    match = _CATEGORICAL_UNDETERMINED_SYLLOGISM.fullmatch(question or "")
    if not match:
        return None
    groups = {key: _normalized_words(value) for key, value in match.groupdict().items()}
    if groups["subject"] != groups["subject_2"] or groups["middle"] != groups["middle_2"] or groups["predicate"] != groups["predicate_2"]:
        return None
    # The existential counterexample says only that *some* middle-class members
    # are outside the predicate class. They need not be members of the subject
    # class, so the queried conclusion is not determined by these premises.
    return "Cannot be determined"


def _is_undetermined_option(value):
    return _normalized_words(value) in {
        "cannot be determined", "cannot determine", "undetermined",
        "insufficient information", "not enough information",
    }


def _repair_deterministic_logic_answer(question, options, answer, explanation, slot, slot_index):
    verified_text = _deterministic_syllogism_answer(question, slot)
    if verified_text is None:
        return answer, explanation
    matches = [key for key, value in options.items() if _is_undetermined_option(value)]
    if len(matches) != 1:
        raise ValueError("deterministic logic verifier answer is not represented by exactly one option")
    verified_key = matches[0]
    if verified_key == answer:
        return answer, explanation
    old_answer = options[answer]
    premises = _CATEGORICAL_UNDETERMINED_SYLLOGISM.fullmatch(question or "")
    subject = clean_text(premises.group("subject"), 80)
    middle = clean_text(premises.group("middle"), 80)
    predicate = clean_text(premises.group("predicate"), 80)
    explanation = (
        f"The premises place all {subject} within {middle}, but only say some {middle} are not {predicate}. "
        f"Those {middle} need not be {subject}, so whether some {subject} are not {predicate} is not determined. "
        f"Answer = {options[verified_key]}."
    )
    logging.getLogger(__name__).warning(
        "Question validation repaired internal_code=LOGIC_VERIFY_REPAIRED slot_index=%s topic=%s old_answer=%r new_answer=%r",
        slot_index if slot_index is not None else "unknown",
        slot.get("topic"),
        old_answer,
        options[verified_key],
    )
    return verified_key, explanation


def _inequality_relation(left, operator, right):
    operator = re.sub(r"\s+", " ", operator.casefold())
    if operator in {"<", "is less than"}: return right, left
    if operator in {">", "is greater than"}: return left, right
    if operator in {"=", "equal", "equals"}: return left, right
    return None


def _validate_inequality_conclusion(question, options, answer, slot):
    if slot.get("category") != "Logical Reasoning" or "inequal" not in str(slot.get("topic", "")).casefold():
        return
    relations = list(_INEQUALITY.finditer(question or ""))
    if len(relations) < 2:
        return
    greater_than = {}
    equal = {}

    def root(value):
        equal.setdefault(value, value)
        if equal[value] != value:
            equal[value] = root(equal[value])
        return equal[value]

    parsed = []
    for relation in relations:
        left, operator, right = relation.groups()
        edge = _inequality_relation(left.upper(), operator, right.upper())
        if edge is None:
            continue
        if operator.strip() in {"=", "equal", "equals"}:
            equal.setdefault(edge[0], edge[0]); equal.setdefault(edge[1], edge[1])
            equal[root(edge[0])] = root(edge[1])
        else:
            parsed.append(edge)
    for greater, lesser in parsed:
        greater_than.setdefault(root(greater), set()).add(root(lesser))

    def has_greater_path(start, target):
        pending, visited = [start], set()
        while pending:
            current = pending.pop()
            if current == target:
                return True
            if current not in visited:
                visited.add(current)
                pending.extend(greater_than.get(current, ()))
        return False

    for greater, lesser in parsed:
        greater, lesser = root(greater), root(lesser)
        if greater == lesser or has_greater_path(lesser, greater):
            raise ValueError("logical inequality premises are inconsistent")

    def entails(left, operator, right):
        left, right = left.upper(), right.upper()
        if operator.strip() in {"=", "equal", "equals"}:
            return root(left) == root(right)
        edge = _inequality_relation(left, operator, right)
        if edge is None:
            return False
        start, target = root(edge[0]), root(edge[1])
        return start != target and has_greater_path(start, target)

    conclusion = _INEQUALITY.fullmatch(options[answer].strip())
    if conclusion and not entails(*conclusion.groups()):
        raise ValueError("logical inequality conclusion is not established by the premises")


# A question that points at something it does not include: "What tone does the
# author use in the passage?" with no passage cannot be answered.
_NEEDS_MATERIAL = re.compile(
    r"\b(?:passage|paragraph|excerpt)\b"
    r"|\b(?:following|given|above|below)\s+(?:table|chart|graph|diagram|figure|data|dataset|code|snippet|text|image)\b",
    re.IGNORECASE,
)
_HAS_MATERIAL = re.compile(r"`|\n|['\"‘“][^'\"’”]{20,}['\"’”]|:\s*\S.{29,}", re.DOTALL)


def missing_material(question):
    return bool(_NEEDS_MATERIAL.search(question or "")) and not _HAS_MATERIAL.search(question or "")


# "If A > B, B D": a comparison question where two letters sit side by side with
# nothing between them. Saved questions were damaged this way by the old tag
# stripping, and the bank and the stored-question filler both validate before
# reuse, so this also stops those being served again.
_RELATION_SYMBOL = re.compile(r"[<>≤≥≠]")
_LOST_RELATION = re.compile(r"(?<![A-Za-z0-9])[A-Z]\s+[A-Z0-9](?![A-Za-z0-9])")


def missing_relation(question):
    text = re.sub(r"```.*?```", " ", question or "", flags=re.DOTALL)
    return bool(_RELATION_SYMBOL.search(text)) and bool(_LOST_RELATION.search(text))


def validate_generated_item(item, slot, internal_values=(), slot_index=None):
    selected_language=str(slot.get("technical_language") or "python").lower()
    if not isinstance(item, dict):
        raise ValueError("generated question must be an object")
    _validate_slot_metadata(item, slot)
    item=apply_structured_code_fields(item,slot["category"],selected_language)
    required = {"question","options","correct_answer","explanation","category","topic","difficulty"}
    if not isinstance(item, dict) or not required.issubset(item): raise ValueError("missing required fields")
    if missing_material(item["question"]):
        raise ValueError("question refers to a passage, table or data it does not include; put it in the question, or ask something self-contained")
    if missing_relation(item["question"]):
        raise ValueError("question has two terms with no relation between them; state every comparison in full, such as B < C")
    options = item["options"]
    if not isinstance(options, dict) or set(options) != {"A","B","C","D"}: raise ValueError("options must be A-D")
    technical=slot["category"]=="Technical Aptitude"
    if technical:
        # Validate before prose normalization: clean_text folds newlines and
        # can otherwise hide an unfenced multi-line program.
        for value in (item["question"],*options.values(),item["explanation"]):
            validate_fenced_code(canonicalize_unlabelled_fences(value,selected_language),selected_language)
    options = {
        key:(normalize_fenced_text(canonicalize_unlabelled_fences(value,selected_language),500) if technical else clean_text(value,500))
        for key,value in options.items()
    }
    if all(re.match(r"^[A-D]\.\s+\S+", value) for value in options.values()):
        options = {key: re.sub(r"^[A-D]\.\s+", "", value) for key, value in options.items()}
    option_keys = [_option_key(value) for value in options.values()]
    if any(not value for value in options.values()) or len(set(option_keys)) != 4: raise ValueError("options must be unique and non-empty")
    answer = clean_text(item["correct_answer"],1).upper()
    if answer not in options: raise ValueError("invalid answer key")
    question = normalize_fenced_text(canonicalize_unlabelled_fences(item["question"],selected_language),2000) if technical else clean_text(item["question"],2000)
    explanation = (
        normalize_fenced_text(canonicalize_unlabelled_fences(item["explanation"],selected_language),3000,normalize_explanation)
        if technical else normalize_explanation(item["explanation"],3000)
    )
    if technical:
        for value in (question,*options.values(),explanation):
            validate_fenced_code(value,selected_language)
    _validate_plain_text_no_latex(question, options, explanation, technical=technical)
    public_text="\n".join((question,*options.values(),explanation))
    if INTERNAL_TOKEN_PATTERN.search(public_text):raise ValueError("generated content exposes an internal prompt token")
    exposed_values=[str(value).strip() for value in internal_values if len(str(value).strip())>=4]
    if any(value.casefold() in public_text.casefold() for value in exposed_values):raise ValueError("generated content exposes an internal seed value")
    answer, explanation = _repair_deterministic_logic_answer(
        question, options, answer, explanation, slot, slot_index,
    )
    _validate_question_clarity(question, options, slot["category"], slot.get("topic"))
    _validate_saved_skill_alignment(question, options, explanation, slot)
    _validate_assumptions_and_scope(question, options, slot["category"], slot.get("topic"))
    if len(question) < 12 or len(explanation) < 10: raise ValueError("question or explanation too short")
    if len(question) > 600: raise ValueError("question exceeds 600 characters")
    if len(explanation) > 600: raise ValueError("explanation exceeds 600 characters")
    # "Answer = $5.00." alone (an empty reason from the model) taught nothing
    # and printed as the whole explanation in the PDF. Everything before the
    # final "Answer =" must actually say why.
    reasoning=re.sub(r"\bAnswer\s*=.*$","",explanation,flags=re.IGNORECASE|re.DOTALL)
    # A shown calculation ("Males = 60% of 200 = 120") also explains a numeric
    # caselet or chart answer, even in fewer words. It must be a real operation
    # between numbers, not just "= 120" restating the answer.
    shows_calculation=bool(re.search(r"\d\s*(?:[-+*/×÷x]|%\s*of)\s*\$?\d",reasoning))
    words=len(re.findall(r"[A-Za-z]{2,}",reasoning))
    if slot["category"]!="Quantitative Aptitude" and words<6 and not shows_calculation: raise ValueError("explanation must explain why the answer is correct, not only state the answer")
    if _has_self_correction(explanation): raise ValueError("explanation contains self-correction or option guessing")
    if _has_redundant_repetition(explanation): raise ValueError("explanation redundantly repeats a calculation or phrase")
    if not _states_correct_answer(explanation,options[answer],answer): raise ValueError("explanation does not support the correct answer")
    _validate_explicit_arithmetic_answer(question, options, answer)
    _validate_terminating_decimal_answer(question, options, answer)
    _validate_two_set_union_answer(question, options, answer, slot)
    _validate_explanation_arithmetic(explanation, options, answer)
    _validate_partnership_answer(question, options, answer)
    _validate_inequality_conclusion(question, options, answer, slot)
    _validate_cardinal_direction_answer(question, options, answer, slot)
    _validate_known_computer_fact(question, options, answer, slot)
    _validate_simple_java_output(question, options, answer, slot)
    _validate_coding_decoding_answer(question, options, answer, explanation, slot)
    option_has_number=bool(re.search(r"-?\d+(?:[.,]\d+)?%?",options[answer]))
    uses_steps=bool(re.search(r"\bStep\s+\d+\s*:",explanation,re.IGNORECASE))
    # Only quantitative questions require a formal calculated conclusion.
    # Reasoning questions can legitimately use numbered logic steps and a
    # numeric option without being a mathematical derivation.
    if slot["category"]=="Quantitative Aptitude" and not _has_matching_math_conclusion(explanation,options[answer]): raise ValueError("structured explanation must derive and end with the matching answer")
    return {**slot,"question":question,"options":options,"correct_answer":answer,"explanation":explanation,"content_hash":content_hash(question),"structural_hash":structural_hash(question,slot["category"],slot["topic"])}
