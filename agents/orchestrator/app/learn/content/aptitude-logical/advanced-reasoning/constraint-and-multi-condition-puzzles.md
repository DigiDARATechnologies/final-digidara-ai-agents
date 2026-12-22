---
title: Constraint and multi-condition puzzles
agent_category: Logical Reasoning
agent_topic:
- Constraint Satisfaction
- Multi-Condition Ordering
summary: Solve scheduling and matching puzzles by fixing the certain clues first, listing the few possible cases, and eliminating the ones that break a rule — the core of constraint satisfaction.
takeaways:
- Place fixed facts first ('R is on Wednesday')
- Pair clues ('S is right after T') leave only a few positions — list them all
- Test each case against every rule; the survivor is the answer
---
## Constraint satisfaction in four steps

1. **Draw the frame**: days, floors, seats or a grid of people × attributes.
2. **Fix certainties**: direct clues go in first.
3. **Branch**: for linked clues, list every possible case.
4. **Eliminate**: strike out cases that break any rule.

## Scheduling puzzle

:::example Five talks
P, Q, R, S and T give one talk each, Monday to Friday.

1. R is on Wednesday.
2. P is on some day before Q.
3. S is on the day right after T.
4. Q is not on Friday.

**Solution.**
- R fixed on Wednesday.
- T, S must be Mon–Tue or Thu–Fri.
- Case 1: T Mon, S Tue → P and Q on Thu and Fri, P first, so Q on Friday. ✗ (rule 4)
- Case 2: T Thu, S Fri → P Mon, Q Tue. ✓

| Mon | Tue | Wed | Thu | Fri |
| --- | --- | --- | --- | --- |
| P | Q | R | T | S |
:::

## Matching puzzle

:::example People, cities, jobs
A, B and C live in Delhi, Pune and Chennai, and are a doctor, an engineer and a teacher.

1. The engineer lives in Pune.
2. C is the doctor.
3. B does not live in Pune.
4. The teacher lives in Chennai.

**Solution.**
- C is the doctor, so the engineer is A or B.
- The engineer lives in Pune and B does not, so **A is the engineer in Pune**.
- B is the teacher, so **B lives in Chennai**, and **C, the doctor, lives in Delhi**.

| Person | City | Job |
| --- | --- | --- |
| A | Pune | Engineer |
| B | Chennai | Teacher |
| C | Delhi | Doctor |
:::

:::tip
Mark impossible combinations with ✗ in a grid. When a row has only one empty cell left, it must be ✓.
:::

## Practice

**Q1.** In the five-talks puzzle, who speaks right before R? **Answer: Q.**

**Q2.** Add the rule "P is not on Monday" to the same puzzle. What happens? **Answer: no solution** — the puzzle becomes impossible, so check the rules again.

:::practice aptitude
Practise puzzles in the Aptitude Trainer.
:::
