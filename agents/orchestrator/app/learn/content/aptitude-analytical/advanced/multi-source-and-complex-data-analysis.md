---
title: Multi-source and complex data analysis
agent_category: Analytical Reasoning
agent_topic:
- Multi-Source Analysis
- Complex Data Interpretation
summary: Combine a table, a chart and a text note to answer questions none of them answers alone, and handle derived measures such as per-unit values and weighted averages.
takeaways:
- Note what each source gives and the common key (year, region, product) that links them
- Derived measures: per-unit = total ÷ count; weighted average uses counts as weights
- If a question needs data that no source gives, the answer is 'cannot be determined'
---
## Three sources

**Source 1 — Table: employees by office**

| Office | Employees | Avg. salary (₹ lakh) |
| --- | --- | --- |
| Bengaluru | 400 | 12 |
| Hyderabad | 250 | 10 |
| Pune | 350 | 9 |

**Source 2 — Chart: share of employees in tech roles**

| Office | Bengaluru | Hyderabad | Pune |
| --- | --- | --- | --- |
| Tech share | 75% | 60% | 40% |

**Source 3 — Note:** "Tech employees in every office earn 20% more than the office's non-tech employees."

## Questions

:::example Q1. Total salary bill
**Solution.** 400 × 12 + 250 × 10 + 350 × 9 = 4,800 + 2,500 + 3,150 = **₹10,450 lakh**.
:::

:::example Q2. Company-wide average salary
**Solution.** Weighted average = 10,450 / 1,000 = **₹10.45 lakh** — not the simple average (12 + 10 + 9)/3 = 10.33.
:::

:::example Q3. Tech employees in all offices
**Solution.** 300 + 150 + 140 = **590**.
:::

:::example Q4. Average non-tech salary in Pune
**Solution.** Let non-tech salary = s, tech = 1.2s. In Pune, 40% tech: 0.4 × 1.2s + 0.6 × s = 9 → 1.08s = 9 → s ≈ **₹8.33 lakh**.
:::

:::example Q5. Average age in Hyderabad?
**Solution.** No source gives ages: **cannot be determined**.
:::

## Habits for complex data interpretation

- Make a one-line **source map** before reading questions.
- Convert percentages to counts early; counts add, percentages do not.
- Use **weighted** averages when groups differ in size.
- Round only at the end.

## Practice

**Q1.** Which office has the most non-tech employees? **Answer: Pune** (210).

**Q2.** Tech employees as a percentage of the whole company? **Answer: 59%.**

:::practice aptitude
Practise data interpretation sets in the Aptitude Trainer.
:::
