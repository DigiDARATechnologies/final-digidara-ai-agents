---
title: Functions and graphs
agent_category: Quantitative Aptitude
agent_topic:
- Functions & Graphs
summary: Evaluate and compose functions, find inverses and domains, tell even and odd functions apart, and read common graphs such as lines, parabolas and |x|.
takeaways:
- f(g(x)) means apply g first, then f
- A quadratic ax² + bx + c turns at x = −b/2a
- f(x) + k moves a graph up; f(x − h) moves it right
---
## Evaluating and composing

:::example Composition
f(x) = 2x + 3 and g(x) = x². Find f(g(2)) and g(f(2)).

**Solution.** g(2) = 4, so f(g(2)) = 2 × 4 + 3 = **11**. f(2) = 7, so g(f(2)) = **49**. Order matters.
:::

:::example Inverse
Find the inverse of f(x) = 2x + 3.

**Solution.** Write y = 2x + 3 and solve for x: x = (y − 3)/2. So **f⁻¹(x) = (x − 3)/2**.
:::

## Domain

| Function | Condition | Domain |
| --- | --- | --- |
| √(x − 2) | inside ≥ 0 | x ≥ 2 |
| 1/(x − 3) | denominator ≠ 0 | x ≠ 3 |
| log(x − 1) | inside > 0 | x > 1 |

## Even and odd

- **Even:** f(−x) = f(x), symmetric about the y-axis (x², |x|, cos x).
- **Odd:** f(−x) = −f(x), symmetric about the origin (x³, x, sin x).

## Common graphs

| Graph | Shape | Key fact |
| --- | --- | --- |
| y = mx + c | straight line | slope m, meets the y-axis at c |
| y = ax² + bx + c | parabola | opens up if a > 0; vertex at x = −b/2a |
| y = abs(x), the modulus | V shape | vertex at the origin |
| y = 1/x | two curves | never touches the axes |

:::formula
Shifts: y = f(x) + k moves up by k;  y = f(x − h) moves right by h;  y = −f(x) flips about the x-axis
:::

:::example Maximum of a quadratic
Find the maximum value of f(x) = −x² + 4x + 1.

**Solution.** The vertex is at x = −4/(2 × −1) = 2. f(2) = −4 + 8 + 1 = **5**.
:::

:::example Equation with modulus
Solve |x − 2| = 3.

**Solution.** x − 2 = 3 or x − 2 = −3, so **x = 5 or x = −1**.
:::

:::example Functional equation
f(x + y) = f(x) + f(y) for all x, y, and f(1) = 3. Find f(5).

**Solution.** f(2) = f(1) + f(1) = 6, and so on: f(5) = 5 × f(1) = **15**.
:::

## Practice

**Q1.** f(x) = 3x − 1. Find f(f(2)). **Answer: 14** (f(2) = 5, f(5) = 14).

**Q2.** Roots of f(x) = x² − 5x + 6? **Answer: x = 2 and x = 3.**

**Q3.** f(x) = 1/(1 − x). Find f(f(x)). **Answer: (x − 1)/x.** Applying f a third time gives back x.

**Q4.** Is f(x) = x³ + x even, odd or neither? **Answer: Odd.**

:::trick
For a graph question, test one or two easy points (x = 0, x = 1) in each option. The wrong graphs usually fail at once.
:::
