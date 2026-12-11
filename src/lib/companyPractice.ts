import type { ChatOption } from "../types";

/**
 * Company Prep practice: a "Practise this" box in a Company Prep lesson opens an
 * agent straight on that lesson's topics. This is a second way into the agent;
 * opening it from the sidebar is unchanged.
 *
 * A lesson box names what to practise:
 *   :::practice aptitude sets=numerical,reasoning
 *   :::practice communication-coach focus=hr
 *   :::practice leetcode focus=strings
 * The company comes from the course (company-<id>), so a box never repeats it.
 * Every name below must match the agent's own list: the aptitude topics in
 * agents/aptitude_agent/backend/app/topic_config.py and the coding topics in
 * agents/codeforge_agent/services/lms-api/lms_api/catalog.py (both are checked
 * by tests/frontend/companyPractice.test.ts).
 */

export type PracticeKind = "aptitude" | "communication" | "coding";

export interface PracticeContext {
  source: "company-prep";
  kind: PracticeKind;
  /** Company id, as in the course slug company-<id>. */
  company: string;
  companyName: string;
  /** The lesson the box is in. */
  lesson?: string;
  /** Aptitude: the sets to offer (empty or missing: every set of the company). */
  sets?: string[];
  /** Communication and coding: the preset to start. */
  focus?: string;
}

/** Option values the agents answer while a Company Prep start is on screen. */
export const PRACTICE_START = "__company_practice_start__";
export const PRACTICE_MENU = "__company_practice_menu__";

export const COMPANY_NAMES: Record<string, string> = {
  tcs: "TCS", infosys: "Infosys", wipro: "Wipro", hcltech: "HCLTech", "tech-mahindra": "Tech Mahindra",
  ltimindtree: "LTM", accenture: "Accenture", cognizant: "Cognizant", capgemini: "Capgemini", ibm: "IBM",
};

/** The company a course belongs to, from its slug company-<id>. */
export function companyOfCourse(slug: string | undefined): { company: string; companyName: string } | undefined {
  const id = /^company-(.+)$/.exec(slug ?? "")?.[1];
  return id && COMPANY_NAMES[id] ? { company: id, companyName: COMPANY_NAMES[id] } : undefined;
}

// ---------------------------------------------------------------- Aptitude

export interface AptitudeSet {
  id: string;
  label: string;
  category: "Quantitative Aptitude" | "Logical Reasoning" | "Verbal Ability" | "Analytical Reasoning" | "Computer Fundamentals" | "Technical Aptitude";
  topics: string[];
}

const QUANT_CORE = ["Percentages", "Profit & Loss", "Ratio & Proportion", "Time & Work", "Time & Distance", "Number Systems", "Average", "Simple Interest"];
const LOGICAL_CORE = ["Number Series", "Coding-Decoding", "Blood Relations", "Direction Sense", "Linear Seating Arrangement", "Syllogism", "Statement & Conclusion"];
const VERBAL_CORE = ["Reading Comprehension", "Error Spotting", "Sentence Completion", "Para Jumbles", "Synonyms", "Antonyms", "Fill in the Blanks"];
const PSEUDOCODE = ["Pseudocode", "Output Prediction", "Code Tracing", "Loops", "Conditional Statements", "Recursion"];
const CS_CORE = ["Operating Systems", "Networking Basics", "Database Basics", "Network Protocols", "Relational Databases", "SQL Fundamentals", "Software Development Lifecycle", "Cloud Computing Basics"];
const GAMES = ["Pattern Recognition", "Sequence Analysis", "Matrix Reasoning", "Logical Puzzles", "Observation Skills", "Simple Arrangements"];

const quant = (label: string, topics: string[] = QUANT_CORE): AptitudeSet => ({ id: "quant", label, category: "Quantitative Aptitude", topics });
const logical = (label: string, topics: string[] = LOGICAL_CORE): AptitudeSet => ({ id: "logical", label, category: "Logical Reasoning", topics });

/** Each company's aptitude sections, in the order its test has them. */
export const APTITUDE_SETS: Record<string, AptitudeSet[]> = {
  tcs: [
    { id: "numerical", label: "Numerical Ability", category: "Quantitative Aptitude", topics: [...QUANT_CORE, "Mixtures & Alligations", "Probability"] },
    { id: "reasoning", label: "Reasoning Ability", category: "Logical Reasoning", topics: [...LOGICAL_CORE, "Data Sufficiency"] },
    { id: "verbal", label: "Verbal Ability", category: "Verbal Ability", topics: VERBAL_CORE },
    { id: "advanced-quant", label: "Advanced Quantitative (Digital and Prime)", category: "Quantitative Aptitude",
      topics: ["Permutations & Combinations", "Probability", "Geometry", "Mensuration", "Algebraic Equations", "Advanced Data Interpretation", "Sequences & Series"] },
    { id: "advanced-reasoning", label: "Advanced Reasoning (Digital and Prime)", category: "Logical Reasoning",
      topics: ["Complex Seating Arrangement", "Advanced Logic Puzzles", "Critical Reasoning", "Data Sufficiency", "Input-Output", "Syllogism"] },
  ],
  infosys: [
    { id: "math", label: "Mathematical Ability", category: "Quantitative Aptitude",
      topics: ["Permutations & Combinations", "Probability", "Number Systems", "Time & Work", "Time & Distance", "Percentages", "Profit & Loss", "Algebraic Equations", "Basic Data Interpretation"] },
    { id: "reasoning", label: "Reasoning Ability", category: "Logical Reasoning",
      topics: ["Linear Seating Arrangement", "Circular Seating Arrangement", "Blood Relations", "Syllogism", "Data Sufficiency", "Coding-Decoding", "Input-Output", "Statement & Conclusion"] },
    { id: "puzzles", label: "Puzzles", category: "Logical Reasoning",
      topics: ["Logical Puzzles", "Linear & Circular Grid Puzzles", "Advanced Logic Puzzles", "Linear Seating Arrangement", "Circular Seating Arrangement", "Ranking & Ordering"] },
    { id: "verbal", label: "Verbal Ability", category: "Verbal Ability",
      topics: ["Reading Comprehension", "Sentence Correction", "Error Spotting", "Para Jumbles", "Sentence Completion", "Vocabulary in Context", "Fill in the Blanks"] },
  ],
  wipro: [quant("Quantitative Ability"), logical("Logical Ability", [...LOGICAL_CORE, "Analogy", "Odd One Out"])],
  hcltech: [quant("Quantitative Aptitude"), logical("Logical Reasoning", [...LOGICAL_CORE, "Data Sufficiency"])],
  "tech-mahindra": [quant("Quantitative Aptitude", [...QUANT_CORE, "Mixtures & Alligations"]), logical("Logical Reasoning", [...LOGICAL_CORE, "Data Sufficiency"])],
  ltimindtree: [
    quant("Quantitative Aptitude"),
    logical("Logical Reasoning", [...LOGICAL_CORE, "Data Sufficiency"]),
    { id: "cs", label: "Computer Science basics", category: "Computer Fundamentals", topics: CS_CORE },
  ],
  accenture: [
    { id: "abstract", label: "Abstract Reasoning", category: "Analytical Reasoning",
      topics: ["Pattern Recognition", "Sequence Analysis", "Matrix Reasoning", "Classification Rules", "Observation Skills", "Rule Matching"] },
    { id: "critical", label: "Critical Reasoning and Problem Solving", category: "Logical Reasoning",
      topics: ["Critical Reasoning", "Statement & Assumption", "Statement & Conclusion", "Course of Action", "Cause & Effect Logic", "Assertion & Reason", "Data Sufficiency"] },
    { id: "pseudocode", label: "Pseudocode", category: "Technical Aptitude", topics: PSEUDOCODE },
    { id: "ms-office", label: "MS Office and common applications", category: "Computer Fundamentals",
      topics: ["Computer Basics", "Software Types", "File Systems", "Internet Basics", "Networking Basics", "Cybersecurity Basics", "Cloud Computing Basics"] },
  ],
  cognizant: [
    quant("Quantitative Aptitude", [...QUANT_CORE, "Probability", "Permutations & Combinations"]),
    logical("Logical Reasoning", [...LOGICAL_CORE, "Data Sufficiency"]),
  ],
  capgemini: [
    { id: "pseudocode", label: "Pseudocode", category: "Technical Aptitude", topics: PSEUDOCODE },
    { id: "games", label: "Game-based aptitude", category: "Analytical Reasoning", topics: GAMES },
    { id: "cs", label: "Technical MCQs (CS basics)", category: "Computer Fundamentals", topics: CS_CORE },
  ],
  ibm: [
    { id: "games", label: "Cognitive games", category: "Analytical Reasoning", topics: GAMES },
    { id: "numbers", label: "Number series and quick maths", category: "Quantitative Aptitude",
      topics: ["Number Series & Patterns", "Simplification", "Percentages", "Average", "Fractions & Decimals", "Ratio & Proportion"] },
  ],
};

/** The sets a box offers: the ones it names, or every set of the company. */
export function aptitudeSetsFor(context: PracticeContext): AptitudeSet[] {
  const all = APTITUDE_SETS[context.company] ?? [];
  const named = (context.sets ?? []).map((id) => all.find((set) => set.id === id)).filter((set): set is AptitudeSet => Boolean(set));
  return named.length ? named : all;
}

// ----------------------------------------------------------- Communication

export interface CommunicationPreset {
  id: string;
  label: string;
  mode: "speaking" | "writing" | "gd" | "pronunciation";
  /** Speaking and writing topic; {company} is replaced by the company name. */
  topic?: string;
  intro: string;
}

export const COMMUNICATION_PRESETS: Record<string, CommunicationPreset> = {
  hr: { id: "hr", label: "HR interview answers", mode: "speaking", topic: "Tell me about yourself and why you want to join {company}",
    intro: "Answer HR questions out loud. The coach asks follow-up questions and scores your grammar, fluency and clarity." },
  gd: { id: "gd", label: "Group discussion", mode: "gd",
    intro: "Debate a topic with two AI participants, Arjun and Meera, as in a real group discussion round. You pick the topic next." },
  essay: { id: "essay", label: "Essay writing", mode: "writing", topic: "Technology in education: boon or bane?",
    intro: "Write a short essay. The coach checks your grammar, structure and vocabulary." },
  writing: { id: "writing", label: "Written English", mode: "writing", topic: "Describe a project you worked on and what you learnt from it",
    intro: "Write a short paragraph. The coach corrects your grammar and shows a better version." },
  "read-aloud": { id: "read-aloud", label: "Reading aloud", mode: "pronunciation",
    intro: "Read sentences aloud and get a pronunciation score, as in the spoken English test." },
  speaking: { id: "speaking", label: "Spoken English", mode: "speaking", topic: "Introduce yourself and talk about your strengths",
    intro: "Speak on a simple topic. The coach scores your grammar, fluency and clarity." },
  pressure: { id: "pressure", label: "Situational questions", mode: "speaking", topic: "How do you handle pressure and tight deadlines?",
    intro: "Answer a situational question out loud, as in a personality or HR round." },
};

export function communicationPresetFor(context: PracticeContext): CommunicationPreset {
  return COMMUNICATION_PRESETS[context.focus ?? ""] ?? COMMUNICATION_PRESETS.speaking;
}

export function presetTopic(preset: CommunicationPreset, context: PracticeContext): string {
  return (preset.topic ?? "").replace(/\{company\}/g, context.companyName);
}

// ------------------------------------------------------------------ Coding

export interface CodingPreset {
  id: string;
  label: string;
  /** CodeForge technology slug. */
  technology: "python" | "mysql";
  /** CodeForge topic names in that technology. */
  topics: string[];
}

export const CODING_PRESETS: Record<string, CodingPreset> = {
  basics: { id: "basics", label: "Coding basics", technology: "python", topics: ["Loops", "Conditions", "Lists", "Strings"] },
  arrays: { id: "arrays", label: "Number and array problems", technology: "python", topics: ["Lists", "Loops", "Conditions", "Operators"] },
  strings: { id: "strings", label: "String problems", technology: "python", topics: ["Strings"] },
  advanced: { id: "advanced", label: "Advanced problems", technology: "python", topics: ["Lists", "Dictionaries", "Sets", "Functions"] },
  sql: { id: "sql", label: "SQL queries", technology: "mysql", topics: ["SELECT", "WHERE", "Joins", "GROUP BY", "Aggregate Functions", "Subqueries"] },
  tracing: { id: "tracing", label: "Output prediction", technology: "python", topics: ["Operators", "Loops", "Conditions", "Functions"] },
  oop: { id: "oop", label: "OOP and functions", technology: "python", topics: ["Object-Oriented Programming", "Functions", "Exception Handling"] },
  debugging: { id: "debugging", label: "Debugging", technology: "python", topics: ["Debugging", "Exception Handling", "Loops"] },
};

export function codingPresetFor(context: PracticeContext): CodingPreset {
  return CODING_PRESETS[context.focus ?? ""] ?? CODING_PRESETS.basics;
}

// ------------------------------------------------------------- Lesson box

const KIND_BY_AGENT: Record<string, PracticeKind> = { aptitude: "aptitude", communication: "communication", codeforge: "coding" };

/** A practice box's line after ":::practice": the agent id, then key=value settings. */
export function parsePracticeArg(arg: string): { agentId: string; settings: Record<string, string> } {
  const [agentId = "", ...rest] = arg.trim().split(/\s+/);
  const settings: Record<string, string> = {};
  for (const token of rest) {
    const match = /^([a-z]+)=(.+)$/.exec(token);
    if (match) settings[match[1]] = match[2];
  }
  return { agentId, settings };
}

/** The Company Prep context a box sends, or undefined outside Company Prep or for other agents. */
export function practiceContextFor(
  agentKind: string | undefined,
  settings: Record<string, string>,
  source: { company: string; companyName: string; lesson?: string } | undefined,
): PracticeContext | undefined {
  const kind = agentKind ? KIND_BY_AGENT[agentKind] : undefined;
  if (!kind || !source) return undefined;
  const sets = settings.sets?.split(",").map((s) => s.trim()).filter(Boolean);
  return { source: "company-prep", kind, ...source, ...(sets?.length ? { sets } : {}), ...(settings.focus ? { focus: settings.focus } : {}) };
}

/** A short line under the box's button: what the agent opens on. */
export function practiceLabel(context: PracticeContext): string {
  if (context.kind === "aptitude") {
    const sets = aptitudeSetsFor(context);
    return sets.length === 1 ? `${sets[0].label}, ${context.companyName} topics` : `${context.companyName} aptitude sections`;
  }
  if (context.kind === "communication") return `${communicationPresetFor(context).label} for ${context.companyName}`;
  return `${codingPresetFor(context).label} for ${context.companyName}`;
}

// ---------------------------------------------------------- Opening message

const MENU_OPTION: ChatOption = { label: "Choose something else", value: PRACTICE_MENU, description: "Open the full menu instead" };

function heading(context: PracticeContext): string {
  return context.lesson ? `**${context.companyName} prep · ${context.lesson}**` : `**${context.companyName} prep**`;
}

const topicList = (topics: string[], max = 4) => topics.length > max ? `${topics.slice(0, max).join(", ")} and more` : topics.join(", ");

/** The first message of an agent opened from a Company Prep box. */
export function practiceWelcome(context: PracticeContext, firstName?: string): { text: string; options: ChatOption[] } {
  const hello = firstName ? `Hi ${firstName}! ` : "";
  if (context.kind === "aptitude") {
    const sets = aptitudeSetsFor(context);
    const options = sets.map((set) => ({ label: set.label, value: `${PRACTICE_START}:${set.id}`, description: `10 questions · ${topicList(set.topics)}` }));
    const text = sets.length === 1
      ? `${hello}Let's practise **${sets[0].label}** on the topics ${context.companyName} tests: ${topicList(sets[0].topics, 6)}. You get 10 questions at your level.`
      : `${hello}Let's practise the ${context.companyName} aptitude sections. Each gives you 10 questions at your level, on the topics ${context.companyName} tests. Pick one to start:`;
    return { text: `${heading(context)}\n\n${text}`, options: [...(sets.length === 1 ? [{ ...options[0], label: `Start ${sets[0].label}` }] : options), MENU_OPTION] };
  }
  if (context.kind === "communication") {
    const preset = communicationPresetFor(context);
    const topic = presetTopic(preset, context);
    const text = `${hello}Let's practise **${preset.label}** for ${context.companyName}. ${preset.intro}${topic ? `\n\nTopic: *${topic}*` : ""}`;
    return { text: `${heading(context)}\n\n${text}`, options: [{ label: `Start ${preset.label}`, value: PRACTICE_START }, MENU_OPTION] };
  }
  const preset = codingPresetFor(context);
  const language = preset.technology === "mysql" ? "MySQL" : "Python";
  const text = `${hello}Let's practise **${preset.label}** for the ${context.companyName} coding round: ${language} problems on ${topicList(preset.topics)}, at your level.`;
  return { text: `${heading(context)}\n\n${text}`, options: [{ label: `Show ${preset.label}`, value: PRACTICE_START }, MENU_OPTION] };
}
