---
title: Scenario and probabilistic analysis
agent_category: Analytical Reasoning
agent_topic:
- Scenario Analysis
- Probabilistic Analysis
summary: Compare options under uncertainty with best, base and worst cases, expected value and simple decision trees.
takeaways:
- Expected value = Σ (outcome × probability)
- Scenario analysis shows the range; expected value gives one comparable number
- Also check the worst case: a higher expected value can carry a risk you cannot afford
---
## Scenario analysis

:::example Three scenarios
A startup forecasts next year's revenue:

| Scenario | Revenue (₹ lakh) | Probability |
| --- | --- | --- |
| Optimistic | 200 | 0.2 |
| Base | 120 | 0.5 |
| Pessimistic | 60 | 0.3 |

**Q.** Expected revenue? **Solution.** 40 + 60 + 18 = **₹118 lakh**.
:::

## Expected value decisions

:::example Launch or not?
Launching a product: 60% chance of ₹50 lakh profit, 40% chance of ₹20 lakh loss. Not launching: a sure ₹15 lakh from licensing.

**Solution.** EV(launch) = 0.6 × 50 − 0.4 × 20 = **₹22 lakh** > ₹15 lakh. Launch has the higher expected value, but there is a 40% chance of a loss — the company must be able to absorb ₹20 lakh.
:::

## Decision trees

:::example Two-stage decision
A test market costs ₹2 lakh. If positive (70%), launching gives ₹50 lakh; if negative (30%), you skip the launch and lose nothing more.

**Solution.** EV = 0.7 × 50 − 2 = **₹33 lakh**, compared with ₹22 lakh for launching without the test. **Test first.**
:::

:::tip
Draw the tree left to right: squares for your choices, circles for chance events. Work out values from right to left.
:::

## Probabilistic analysis

:::example Risk of delay
A project has two independent tasks. Each finishes on time with probability 0.9. Probability the project is on time?

**Solution.** 0.9 × 0.9 = **0.81**. With five such tasks: 0.9⁵ ≈ 0.59 — risk grows quickly.
:::

## Practice

**Q1.** A bet pays ₹100 with probability 0.25, otherwise ₹0, and costs ₹30. Worth it on average? **Answer: No** (EV ₹25 < ₹30).

**Q2.** Optimistic 100 (0.3), base 70 (0.5), pessimistic 20 (0.2). Expected value? **Answer: 69.**

:::practice aptitude
Practise probability-based questions in the Aptitude Trainer.
:::
