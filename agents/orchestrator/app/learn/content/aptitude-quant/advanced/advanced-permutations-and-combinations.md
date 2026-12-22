---
title: Advanced permutations and combinations
agent_category: Quantitative Aptitude
agent_topic:
- Advanced Permutations & Combinations
summary: Circular arrangements, repeated letters, identical objects in boxes, derangements, word rank, restricted committees, diagonals and number of divisors.
takeaways:
- n people round a table: (n − 1)! ways; a necklace: (n − 1)!/2
- n identical things into r boxes: C(n + r − 1, r − 1)
- Number of divisors of pᵃ qᵇ rᶜ = (a + 1)(b + 1)(c + 1)
---
## Circular arrangements

:::formula
n people round a table = (n − 1)!
Beads on a necklace (it can be flipped) = (n − 1)!/2
:::

:::example Round table
In how many ways can 6 people sit round a table? And 6 different beads on a necklace?

**Solution.** Table: 5! = **120**. Necklace: 120/2 = **60**.
:::

## Repeated letters

:::example MISSISSIPPI
How many arrangements of the letters of MISSISSIPPI?

**Solution.** 11 letters: I × 4, S × 4, P × 2, M × 1. 11!/(4! 4! 2!) = **34,650**.
:::

## Identical objects into boxes

:::formula
n identical items into r boxes (empty allowed) = C(n + r − 1, r − 1)
Each box gets at least one = C(n − 1, r − 1)
:::

:::example Ten sweets, three children
**Solution.** Any number each: C(12, 2) = **66**. At least one each: C(9, 2) = **36**.
:::

## Derangements

No item goes to its own place.

| n | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| Dₙ | 0 | 1 | 2 | 9 | 44 |

:::example Letters and envelopes
4 letters go into 4 addressed envelopes. In how many ways is every letter in a wrong envelope? **Solution. D₄ = 9.**
:::

## Rank of a word

:::example Rank of LIFE
Arrange the letters of LIFE in dictionary order. What is the rank of LIFE?

**Solution.** Letters in order: E, F, I, L.
- Starting E, F or I: 3 × 3! = 18
- Starting LE or LF: 2 × 2! = 4
- Starting LI: LIEF, then **LIFE**
- Rank = 18 + 4 + 2 = **24**
:::

## Restricted selections

:::example Committee with at least 2 women
Choose 5 people from 6 men and 4 women with at least 2 women.

**Solution.** 2W3M: 6 × 20 = 120. 3W2M: 4 × 15 = 60. 4W1M: 1 × 6 = 6. Total = **186**.
:::

## Useful counts

:::formula
Diagonals of an n-sided polygon = n(n − 3)/2
Triangles from n points (no three in a line) = C(n, 3)
Divisors of pᵃ qᵇ rᶜ = (a + 1)(b + 1)(c + 1)
:::

:::example Two quick counts
Diagonals of a decagon: 10 × 7/2 = **35**. Divisors of 360 = 2³ × 3² × 5: 4 × 3 × 2 = **24**.
:::

## Practice

**Q1.** Arrangements of BANANA? **Answer: 60.**

**Q2.** Ways to seat 5 people round a table if two must sit together? **Answer: 12** (treat the pair as one: 3! × 2).

**Q3.** Number of divisors of 72? **Answer: 12** (2³ × 3²).

**Q4.** 8 identical balls into 3 different boxes, none empty? **Answer: 21** (C(7, 2)).

:::practice aptitude
Practise counting questions in the Aptitude Trainer.
:::
