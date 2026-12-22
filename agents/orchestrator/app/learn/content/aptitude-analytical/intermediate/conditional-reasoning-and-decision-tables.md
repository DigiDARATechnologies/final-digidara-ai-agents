---
title: Conditional reasoning and decision tables
agent_category: Analytical Reasoning
agent_topic:
- Conditional Reasoning
- Decision Tables
summary: Work with if–then rules, combine several conditions, and use decision tables to list every combination of conditions and the action for each.
takeaways:
- 'If P then Q' tells you nothing when P is false
- 'Only if' reverses direction: 'P only if Q' means 'if P then Q'
- A decision table with n yes/no conditions has 2ⁿ rows
---
## If–then rules

| Statement | Means |
| --- | --- |
| If P, then Q | P guarantees Q |
| P only if Q | if P then Q (Q is necessary) |
| P if and only if Q | both directions |
| Unless P, Q | if not P, then Q |

:::example Only if
"You can sit the exam only if you have 75% attendance." Ravi sat the exam. What follows?

**Solution.** **Ravi has at least 75% attendance.** (Attendance alone does not guarantee sitting the exam.)
:::

:::example Unless
"Unless it rains, we play outside." It did not rain. **Solution.** **We play outside.**
:::

## Decision tables

A decision table lists every combination of conditions and the action for each.

:::example Shipping rules
- Free shipping if the order is over ₹500 **and** the customer is a member.
- Members with orders up to ₹500 pay ₹20.
- Non-members always pay ₹50.

| Member? | Order > ₹500? | Shipping |
| --- | --- | --- |
| Yes | Yes | Free |
| Yes | No | ₹20 |
| No | Yes | ₹50 |
| No | No | ₹50 |

**Q.** A non-member orders ₹800. Shipping? **Answer: ₹50.**
:::

:::tip
With 3 yes/no conditions you need 2³ = 8 rows. Writing all rows shows gaps where the rules say nothing.
:::

## Practice

**Q1.** "If the alarm rings, the guard checks the door." The guard checked the door. Did the alarm ring? **Answer: Cannot tell.**

**Q2.** How many rows does a decision table with 4 yes/no conditions need? **Answer: 16.**

**Q3.** "You get a bonus only if you meet your target." Asha met her target. Does she surely get a bonus? **Answer: No** — meeting the target is necessary, not sufficient.

:::practice aptitude
Practise conditional reasoning in the Aptitude Trainer.
:::
