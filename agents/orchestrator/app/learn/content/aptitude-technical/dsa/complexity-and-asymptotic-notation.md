---
title: Time complexity and asymptotic notation
summary: Big-O, Big-Omega and Big-Theta, counting operations in loops, common complexity classes, space complexity, the Master theorem and amortised analysis.
agent_category: Technical Aptitude
agent_topic:
- Time Complexity
- Asymptotic Notation
- Advanced Complexity Analysis
takeaways:
- Drop constants and lower terms: 3n² + 5n + 2 is O(n²)
- A loop that halves its variable is O(log n); nested full loops are O(n²)
- Master theorem: T(n) = aT(n/b) + f(n) — compare f(n) with n^(log_b a)
---
## The notations

| Notation | Meaning | Think of it as |
| --- | --- | --- |
| O(g) | grows no faster than g | upper bound (worst case usually) |
| Ω(g) | grows at least as fast as g | lower bound |
| Θ(g) | grows exactly like g | tight bound |

## Common classes (fastest to slowest)

| Class | Example |
| --- | --- |
| O(1) | array access, hash lookup (average) |
| O(log n) | binary search |
| O(n) | linear search, one loop |
| O(n log n) | merge sort, heap sort |
| O(n²) | bubble sort, two nested loops |
| O(2ⁿ) | all subsets, naive Fibonacci |
| O(n!) | all permutations |

## Counting loops

:::example Nested loops
```python
for i in range(n):
    for j in range(i, n):
        work()
```
**Solution.** n + (n − 1) + … + 1 = n(n + 1)/2 → **O(n²)**.
:::

:::example Halving
```python
i = n
while i > 1:
    i //= 2
```
**Solution.** **O(log n).**
:::

:::example Mixed
```python
for i in range(n):        # n times
    j = 1
    while j < n:          # log n times
        j *= 2
```
**Solution.** **O(n log n).**
:::

## Advanced complexity analysis

:::formula
Master theorem for T(n) = a T(n/b) + Θ(nᵈ):
d < log_b a → Θ(n^(log_b a))
d = log_b a → Θ(nᵈ log n)
d > log_b a → Θ(nᵈ)
:::

| Recurrence | Algorithm | Result |
| --- | --- | --- |
| T(n) = 2T(n/2) + n | merge sort | Θ(n log n) |
| T(n) = T(n/2) + 1 | binary search | Θ(log n) |
| T(n) = 8T(n/2) + n² | naive matrix multiply (divide and conquer) | Θ(n³) |
| T(n) = T(n − 1) + T(n − 2) | naive Fibonacci | about Θ(1.618ⁿ) |

- **Amortised analysis**: a dynamic array's append is O(1) on average even though resizing sometimes costs O(n).
- **Space complexity**: extra memory used; recursion adds O(depth) stack space.
- **Best, average, worst**: quicksort is O(n log n) on average but O(n²) in the worst case.

## Practice

**Q1.** Complexity of 5n³ + 100n² + 7? **Answer: O(n³).**

**Q2.** T(n) = 4T(n/2) + n. Result? **Answer: Θ(n²).**

**Q3.** Space complexity of recursive binary search? **Answer: O(log n)** (iterative is O(1)).

:::practice leetcode
Practise complexity questions with the coding agent.
:::
