---
title: Constraint optimization, resource allocation and decision optimization
agent_category: Analytical Reasoning
agent_topic:
- Constraint Optimization
- Resource Allocation
- Decision Optimization
summary: Find the best plan under limits — assign workers to tasks at least cost, choose a production mix with linear programming, and pick projects within a budget.
takeaways:
- List every option when there are few; reason about corners when there are many
- In assignment problems, each worker gets exactly one task
- Within a budget, compare total value of feasible combinations, not single items
---
## Resource allocation: assignment

:::example Workers and tasks
Cost (hours) for each worker to do each task:

| | T1 | T2 | T3 |
| --- | --- | --- | --- |
| W1 | 4 | 2 | 8 |
| W2 | 4 | 3 | 5 |
| W3 | 5 | 1 | 6 |

Assign one task each to minimise total hours.

**Solution.** Check the 6 assignments:
- W1-T1, W2-T2, W3-T3 = 13
- W1-T1, W2-T3, W3-T2 = **10**
- W1-T2, W2-T1, W3-T3 = 12
- W1-T2, W2-T3, W3-T1 = 12
- W1-T3, W2-T1, W3-T2 = 13
- W1-T3, W2-T2, W3-T1 = 16

Best: **W1-T1, W2-T3, W3-T2 = 10 hours.**
:::

## Constraint optimization: production mix

:::example Two products
Product A earns ₹40 and needs 2 machine hours and 1 labour hour. Product B earns ₹30 and needs 1 machine hour and 1 labour hour. Limits: 100 machine hours, 80 labour hours.

**Solution.** Maximise 40x + 30y with 2x + y ≤ 100 and x + y ≤ 80.

| Corner | Profit |
| --- | --- |
| (0, 0) | 0 |
| (50, 0) | 2,000 |
| (0, 80) | 2,400 |
| (20, 60) | **2,600** |

Make **20 of A and 60 of B** for ₹2,600.
:::

## Decision optimization: projects within a budget

:::example Budget ₹10 lakh
| Project | Cost | Return |
| --- | --- | --- |
| A | 4 | 6 |
| B | 3 | 5 |
| C | 5 | 7 |
| D | 2 | 2.5 |

**Solution.** Feasible combinations near the budget:
- A + C = 9 → 13
- A + B + D = 9 → 13.5
- **B + C + D = 10 → 14.5** ✓
:::

:::tip
Picking by "best single return" (C) or "best ratio" first can miss the best combination. Check combinations that use the budget fully.
:::

## Practice

**Q1.** In the production example, if B earned ₹50, what is the best mix? **Answer: 0 of A, 80 of B** (₹4,000).

**Q2.** With a budget of 7 in the project example, best choice? **Answer: A + B** (return 11).

:::practice aptitude
Practise optimization questions in the Aptitude Trainer.
:::
