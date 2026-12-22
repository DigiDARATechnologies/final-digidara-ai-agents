---
title: Binary logic and logical deductions
agent_category: Logical Reasoning
agent_topic:
- Binary Logic
- Logical Deductions
summary: AND, OR, NOT and XOR with truth tables, if–then statements and their contrapositive, negations, and valid versus invalid deductions.
takeaways:
- 'If P then Q' is equivalent to 'If not Q then not P', never to 'If Q then P'
- The negation of 'all' is 'at least one is not'
- Either P or Q: if one is false, the other must be true
---
## Logic operators

| P | Q | P AND Q | P OR Q | P XOR Q | NOT P |
| --- | --- | --- | --- | --- | --- |
| 0 | 0 | 0 | 0 | 0 | 1 |
| 0 | 1 | 0 | 1 | 1 | 1 |
| 1 | 0 | 0 | 1 | 1 | 0 |
| 1 | 1 | 1 | 1 | 0 | 0 |

:::example Evaluate
Find 1 AND (0 OR 1), and NOT (1 XOR 1).

**Solution.** 0 OR 1 = 1, so 1 AND 1 = **1**. 1 XOR 1 = 0, so NOT 0 = **1**.
:::

:::example Bitwise
1011 AND 0110 = ? **Solution.** Bit by bit: **0010**. (1011 OR 0110 = 1111; 1011 XOR 0110 = 1101.)
:::

## If–then statements

| Form | Statement | Always true when the original is? |
| --- | --- | --- |
| Original | If P then Q | — |
| Contrapositive | If not Q then not P | Yes |
| Converse | If Q then P | No |
| Inverse | If not P then not Q | No |

:::example Valid deduction
"If it rains, the match is cancelled." The match was **not** cancelled. Conclusion?

**Solution.** By the contrapositive, **it did not rain**.
:::

:::example Invalid deduction
Same rule. The match **was** cancelled. Did it rain?

**Solution.** **Cannot say.** The match might be cancelled for another reason. Assuming rain is the converse error.
:::

## Negations

| Statement | Negation |
| --- | --- |
| All students passed | At least one student did not pass |
| Some cars are red | No car is red |
| P and Q | not P or not Q |
| P or Q | not P and not Q |

## Either–or deductions

:::example Either–or
"Either Ravi is at home or he is at office." Ravi is not at office.

**Solution.** **Ravi is at home.**
:::

## Practice

**Q1.** NOT (0 AND 1) OR 0 = ? **Answer: 1.**

**Q2.** "If a number is divisible by 4, it is even." 14 is even. Is it divisible by 4? **Answer: Cannot conclude from the rule** (in fact it is not).

**Q3.** Negate: "Every employee has an ID card." **Answer: At least one employee does not have an ID card.**

:::practice aptitude
Practise logic and deduction questions in the Aptitude Trainer.
:::
