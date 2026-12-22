---
title: Set theory
agent_category: Quantitative Aptitude
agent_topic:
- Set Theory
summary: Sets, subsets, union and intersection, and the inclusion–exclusion formulas for two and three groups that solve 'how many like neither' questions.
takeaways:
- n(A ∪ B) = n(A) + n(B) − n(A ∩ B)
- For three sets, add singles, subtract pairs, add back the triple
- A set with n elements has 2ⁿ subsets
---
## The language of sets

| Symbol | Meaning | Example (A = {1, 2, 3}, B = {2, 3, 4}) |
| --- | --- | --- |
| A ∪ B | union: in A or B | {1, 2, 3, 4} |
| A ∩ B | intersection: in both | {2, 3} |
| A − B | in A but not in B | {1} |
| A′ | complement: not in A | everything outside A |
| n(A) | number of elements | 3 |

:::formula
Number of subsets of a set with n elements = 2ⁿ
Number of proper subsets = 2ⁿ − 1
Number of non-empty subsets = 2ⁿ − 1
:::

## Two groups

:::formula
n(A ∪ B) = n(A) + n(B) − n(A ∩ B)
Neither = Total − n(A ∪ B)
Only A = n(A) − n(A ∩ B)
:::

:::example Two languages
In a class of 60, 35 speak Hindi, 30 speak Tamil and 12 speak both. How many speak neither?

**Solution.** Hindi or Tamil = 35 + 30 − 12 = 53. Neither = 60 − 53 = **7**.
:::

## Three groups

:::formula
n(A ∪ B ∪ C) = n(A) + n(B) + n(C) − n(A ∩ B) − n(B ∩ C) − n(A ∩ C) + n(A ∩ B ∩ C)
Only A = n(A) − n(A ∩ B) − n(A ∩ C) + n(A ∩ B ∩ C)
Exactly two = (sum of pairs) − 3 × (all three)
:::

:::example Three subjects
Of 100 students, 50 like Maths, 40 Physics and 35 Chemistry. 15 like Maths and Physics, 10 Maths and Chemistry, 12 Physics and Chemistry, and 5 like all three. Find (a) how many like at least one, (b) none, (c) only Maths.

**Solution.**
- (a) 50 + 40 + 35 − 15 − 10 − 12 + 5 = **93**
- (b) 100 − 93 = **7**
- (c) 50 − 15 − 10 + 5 = **30**
:::

:::tip
Draw the Venn diagram and fill it **from the centre outwards**: first the "all three" region, then each "exactly two" region, then each "only" region. Every question then reads straight off the picture.
:::

## Practice

**Q1.** How many subsets does {a, b, c, d} have? **Answer: 16.**

**Q2.** In a survey of 200 people, 120 read paper X, 90 read paper Y and 40 read both. How many read only X? **Answer: 80.**

**Q3.** Using the three-subject example, how many like exactly two subjects? **Answer: 22** (37 − 3 × 5).

:::practice aptitude
Practise set and Venn questions in the Aptitude Trainer.
:::
