---
title: Advanced probability
agent_category: Quantitative Aptitude
agent_topic:
- Advanced Probability
summary: Conditional probability, Bayes' theorem, independent events, the binomial and geometric patterns, expected value and odds.
takeaways:
- P(A given B) = P(A and B) / P(B)
- 'At least one' is easiest as 1 − P(none)
- Exactly r successes in n trials = C(n, r) pʳ (1 − p)ⁿ⁻ʳ
---
## Conditional probability

:::formula
P(A | B) = P(A ∩ B) / P(B)
Independent events: P(A ∩ B) = P(A) × P(B)
:::

:::example Two children
A family has two children and at least one is a boy. What is the chance both are boys?

**Solution.** Equally likely cases with at least one boy: BB, BG, GB. Only BB works, so **1/3**.
:::

## Bayes' theorem

:::formula
P(A | E) = P(A) P(E | A) / [P(A) P(E | A) + P(B) P(E | B)]
:::

:::example Which machine?
Machine A makes 60% of the bolts and 2% of its bolts are defective. Machine B makes 40% and 1% of its bolts are defective. A bolt is defective. What is the chance it came from A?

**Solution.** From A: 0.6 × 0.02 = 0.012. From B: 0.4 × 0.01 = 0.004. P(A | defective) = 0.012 / 0.016 = **3/4**.
:::

## "At least one"

:::example Solving a problem
A solves a problem with probability 1/2 and B with probability 1/3, independently. What is the chance it gets solved?

**Solution.** Neither solves it: (1/2)(2/3) = 1/3. Solved = 1 − 1/3 = **2/3**.
:::

## Repeated trials

:::formula
Binomial: P(exactly r successes in n trials) = C(n, r) pʳ qⁿ⁻ʳ, where q = 1 − p
Geometric: P(first success on trial k) = qᵏ⁻¹ p
:::

:::example Binomial
A fair coin is tossed 4 times. Find P(exactly 2 heads).

**Solution.** C(4, 2) × (1/2)⁴ = 6/16 = **3/8**.
:::

:::example First six
What is the chance that the first six comes on the third throw of a die?

**Solution.** (5/6) × (5/6) × (1/6) = **25/216**.
:::

## Expected value and odds

:::formula
Expected value E = Σ (value × probability)
Odds in favour a : b → P = a/(a + b)
:::

:::example Expected value of a die
**Solution.** (1 + 2 + 3 + 4 + 5 + 6)/6 = **3.5**.
:::

:::warning
"Odds of 3 : 5" is not a probability of 3/5. It means 3 favourable to 5 unfavourable, so P = 3/8.
:::

## Practice

**Q1.** Two dice are thrown. Given that the sum is 8, find P(both show 4). **Answer: 1/5** (cases (2,6), (3,5), (4,4), (5,3), (6,2)).

**Q2.** P(at least one head in 3 tosses)? **Answer: 7/8.**

**Q3.** A game pays ₹10 with probability 0.3 and ₹0 otherwise. Expected payout? **Answer: ₹3.**

**Q4.** Odds against an event are 7 : 3. Find its probability. **Answer: 3/10.**

:::practice aptitude
Practise probability questions in the Aptitude Trainer.
:::
