---
title: Analytical inference and hypothesis testing
agent_category: Analytical Reasoning
agent_topic:
- Analytical Inference
- Hypothesis Testing
summary: Decide what must, could or cannot be true from data, and test a hypothesis fairly — with control groups, sample size and a simple check of whether a difference is real.
takeaways:
- 'Must be true' needs certainty; 'could be true' only needs no contradiction
- A fair test changes one thing and compares against a control
- A small difference in a small sample may be chance
---
## Analytical inference

:::example Must, could, cannot
Data: In a class of 30, every student who scored above 80 in Maths also scored above 70 in Physics. 12 students scored above 80 in Maths.

- At least 12 scored above 70 in Physics. → **Must be true**
- 20 scored above 70 in Physics. → **Could be true**
- Only 10 scored above 70 in Physics. → **Cannot be true**
:::

## Hypothesis testing

A **hypothesis** is a claim to test, such as "the new checkout page increases sales".

| Step | Meaning |
| --- | --- |
| Null hypothesis | No effect: the new page performs the same |
| Test | Show version A to one group and B to another, at random |
| Evidence | Compare results |
| Decision | Reject the null only if the difference is unlikely to be chance |

:::example A/B test
Page A: 1,000 visitors, 50 buy (5.0%). Page B: 1,000 visitors, 65 buy (6.5%). Is B surely better?

**Solution.** Average rate ≈ 5.75%. Standard error of the difference ≈ √(2 × 0.0575 × 0.9425 / 1000) ≈ 1.04 points. The difference is 1.5 points, about 1.4 standard errors — below the usual 2 (1.96). **Not conclusive yet**: collect more data.
:::

:::formula
z ≈ (difference) / (standard error); |z| above about 2 → unlikely to be chance (5% level)
:::

## Fair test checklist

- A **control group** that does not get the change.
- **Random** assignment to groups.
- Change **one thing** at a time.
- A **large enough** sample.
- Decide what counts as success **before** looking at the data.

## Practice

**Q1.** A company tries a new training program on its best team, and their sales rise. What is wrong with concluding that the program works? **Answer: no control group, and the team was not chosen at random.**

**Q2.** "All interns who attended the workshop passed the test. Priya passed." Must Priya have attended? **Answer: No — could be true, not must.**

:::practice aptitude
Practise inference questions in the Aptitude Trainer.
:::
