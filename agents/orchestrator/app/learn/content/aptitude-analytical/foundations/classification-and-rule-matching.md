---
title: Classification and rule matching
agent_category: Analytical Reasoning
agent_topic:
- Classification Rules
- Rule Matching
- Multi-Step Classification
summary: Group items by a rule, match items to rules, and apply multi-step classification where several conditions are checked in order.
takeaways:
- Find the single rule that all but one item share
- Apply rules in the order given; the first matching rule decides
- For multi-step rules, draw a short decision path
---
## Classification (odd one out)

:::example Numbers
9, 25, 49, 81, 63

**Solution.** All except **63** are perfect squares.
:::

:::example Words
Python, Java, Excel, C++, Ruby

**Solution.** All are programming languages except **Excel**, a spreadsheet application.
:::

## Rule matching

:::example Codes
An order code is valid if (1) it starts with a letter, (2) it has exactly 6 characters, and (3) it ends with a digit. Which codes are valid: A1234B, B12345, 123456, C2345?

**Solution.**
- A1234B: ends with a letter ✗
- **B12345: valid ✓**
- 123456: starts with a digit ✗
- C2345: only 5 characters ✗
:::

## Multi-step classification

Rules are applied **in order**; stop at the first one that applies.

:::example Loan category
1. If income ≥ ₹10 lakh → Category A.
2. Else if income ≥ ₹5 lakh and credit score ≥ 750 → Category B.
3. Else if credit score ≥ 650 → Category C.
4. Otherwise → Rejected.

| Applicant | Income (₹ lakh) | Score | Category |
| --- | --- | --- | --- |
| P | 12 | 600 | A |
| Q | 6 | 780 | B |
| R | 6 | 700 | C |
| S | 3 | 620 | Rejected |

**Why R is C:** income is ≥ 5 but the score is below 750, so rule 2 fails; rule 3 applies.
:::

:::tip
Write the rules as a flow: Income ≥ 10? → yes A. No → Income ≥ 5 and score ≥ 750? → yes B. No → score ≥ 650? → yes C, no Rejected.
:::

## Practice

**Q1.** Odd one out: Triangle, Square, Circle, Pentagon. **Answer: Circle** (no straight sides).

**Q2.** Using the loan rules, income ₹4 lakh and score 800? **Answer: Category C.**

**Q3.** Is "Z99999" a valid order code? **Answer: Yes.**

:::practice aptitude
Practise classification questions in the Aptitude Trainer.
:::
