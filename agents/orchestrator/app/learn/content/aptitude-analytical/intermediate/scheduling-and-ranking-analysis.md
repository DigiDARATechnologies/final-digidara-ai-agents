---
title: Scheduling and ranking analysis
agent_category: Analytical Reasoning
agent_topic:
- Scheduling
- Ranking Analysis
- Complex Scheduling
summary: Build schedules from time and order constraints, including complex multi-resource schedules, and work out ranks and positions from comparisons.
takeaways:
- Draw a timeline or a slot grid before placing anything
- Fixed slots first, then 'before/after' chains, then 'not' clues
- Rank from top + rank from bottom − 1 = total
---
## Scheduling with order constraints

:::example Four meetings
Meetings W, X, Y and Z are held in four one-hour slots from 9 am.

1. Z is at 10 am.
2. W is right after Y.
3. X is before Y.

**Solution.** Slots 9, 10, 11, 12 with Z at 10. Y and W need two consecutive free slots: only 11 and 12. X takes 9, which is before Y ✓.

| 9 | 10 | 11 | 12 |
| --- | --- | --- | --- |
| X | Z | Y | W |
:::

:::tip
If no placement satisfies every clue, recheck each one. Tests sometimes include "no valid arrangement" as an option.
:::

## Complex scheduling (several resources)

:::example Two rooms, five sessions
Sessions A–E (1 hour each) must fit in rooms R1 and R2 between 9 and 12. A and B share a speaker (not at the same time). C must be before D. E needs R2. A is at 9 in R1.

| Time | R1 | R2 |
| --- | --- | --- |
| 9–10 | A | C |
| 10–11 | B | E |
| 11–12 | D | — |

**Check.** A and B differ in time ✓. C (9) before D (11) ✓. E in R2 ✓. One valid schedule; others exist, so questions ask what **must** be true, e.g. "B is not at 9" — true in every schedule.
:::

## Critical path (task scheduling)

:::example Project tasks
Task A takes 3 days. B (2 days) and C (4 days) both need A. D (1 day) needs B and C. Shortest project time?

**Solution.** A → C → D = 3 + 4 + 1 = **8 days**. B has 2 days of slack.
:::

## Ranking analysis

:::formula
Total = rank from top + rank from bottom − 1
People between two ranks a and b (same direction) = b − a − 1
:::

:::example Ranks
Ravi is 12th from the top and 19th from the bottom. How many students?

**Solution.** 12 + 19 − 1 = **30**.
:::

:::example Comparisons
P is taller than Q. R is shorter than Q. S is taller than P. Who is the shortest?

**Solution.** S > P > Q > R. **R.**
:::

## Practice

**Q1.** In a row of 40, Meena is 15th from the left. Position from the right? **Answer: 26th.**

**Q2.** In the project example, if C takes 6 days instead, what is the shortest time? **Answer: 10 days.**

:::practice aptitude
Practise scheduling and ranking questions in the Aptitude Trainer.
:::
