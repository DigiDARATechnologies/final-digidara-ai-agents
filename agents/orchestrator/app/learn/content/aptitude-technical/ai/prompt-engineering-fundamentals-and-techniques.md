---
title: Prompt engineering fundamentals and writing techniques
summary: How large language models read prompts, the parts of a good prompt (role, task, context, format, constraints), and practical techniques — clear instructions, examples, step-by-step reasoning and iteration.
agent_category: Technical Aptitude
agent_topic:
- Prompt Engineering Fundamentals
- Prompt Writing Techniques
takeaways:
- Be specific: say the task, the audience, the format and the length
- Give context and examples; the model cannot read your mind
- Iterate: test a prompt, look at failures, refine
---
## How LLMs use a prompt

- An LLM predicts the next **tokens** (pieces of words) from everything in its context window.
- It follows the **instructions and context you give**; vague prompts give generic answers.
- **Temperature** controls randomness: low for facts and code, higher for brainstorming.
- Models can **hallucinate** (state false things confidently), so ask for sources or give the source text.

## Parts of a good prompt

| Part | Example |
| --- | --- |
| Role / audience | "You are a career coach writing for final-year students." |
| Task | "Write a 5-point checklist for a campus interview." |
| Context | "The interview is for a junior data analyst role at a bank." |
| Format | "Use a numbered list, each point under 20 words." |
| Constraints | "Do not mention salary. Use simple English." |

:::example Weak vs strong
**Weak:** "Write about SQL."

**Strong:** "Explain SQL JOINs to a beginner in under 150 words, with one example using tables Students and Courses, and end with a one-line summary."
:::

## Writing techniques

| Technique | How |
| --- | --- |
| Clear instructions | one task per sentence; say what to do, not only what to avoid |
| Delimiters | put source text inside tags or quotes: `<article> … </article>` |
| Few-shot examples | show 2–3 input → output pairs |
| Step-by-step reasoning | "Work through the problem step by step, then give the final answer." |
| Output format | ask for JSON, a table or headings |
| Ask for checks | "If the information is missing, say 'not found'." |

:::example Few-shot classification
```text
Classify the sentiment as Positive, Negative or Neutral.

Review: "Delivery was fast and the product works well." → Positive
Review: "It broke after two days." → Negative
Review: "The box was blue." → Neutral
Review: "Great support team, solved my issue in minutes." →
```
**Expected output:** Positive
:::

## Iterating

1. Write a first prompt.
2. Test it on several real inputs, including hard ones.
3. Note failures (too long, wrong format, made-up facts).
4. Add one fix at a time (a constraint, an example) and test again.

## Practice

**Q1.** Which setting should be low for extracting exact data from invoices? **Answer: Temperature.**

**Q2.** What is giving the model 2–3 worked input–output pairs called? **Answer: Few-shot prompting.**

**Q3.** Name two parts missing from "Summarise this." **Answer: e.g. audience, length or format** (and the text itself in delimiters).

:::practice aptitude
Practise technical questions in the Aptitude Trainer.
:::
