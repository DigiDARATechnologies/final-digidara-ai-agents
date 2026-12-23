---
title: Optimization problems
agent_category: Quantitative Aptitude
agent_topic:
- Optimization
summary: Find the largest or smallest value with the vertex of a quadratic, the AM–GM inequality and corner points of a linear program, applied to profit, pricing and area.
takeaways:
- ax² + bx + c has its turning point at x = −b/2a
- For positive numbers, the AM is at least the GM; equality when the numbers are equal
- A linear objective reaches its best value at a corner of the feasible region
---
## Method 1: the vertex of a quadratic

:::formula
f(x) = ax² + bx + c turns at x = −b/(2a)
a < 0: that point is a maximum     a > 0: it is a minimum
:::

:::example Maximum profit
Profit P = −2x² + 40x − 50 (x in hundreds of units). Find the best x and the maximum profit.

**Solution.** x = −40/(2 × −2) = 10. P = −200 + 400 − 50 = **150**.
:::

:::example Best price
A shop sells 60 items a day at ₹100. Each ₹10 increase loses 3 sales. Which price gives the most revenue?

**Solution.** After k increases: R = (100 + 10k)(60 − 3k) = 6000 + 300k − 30k². Vertex k = 300/60 = 5. Price **₹150**, 45 items, revenue **₹6,750**.
:::

:::example Largest field
A farmer has 100 m of fence to enclose a rectangle against a straight wall (no fence on the wall side). Find the largest area.

**Solution.** Sides x, x and 100 − 2x. Area = x(100 − 2x), largest at x = 25. Area = 25 × 50 = **1,250 m²**.
:::

## Method 2: AM ≥ GM

:::formula
For positive a and b: (a + b)/2 ≥ √(ab), equal when a = b
Fixed sum → product is largest when the parts are equal
Fixed product → sum is smallest when the parts are equal
:::

:::example Minimum of a sum
Find the minimum of x + 16/x for x > 0.

**Solution.** x + 16/x ≥ 2√16 = **8**, reached at x = 4.
:::

## Method 3: corner points (linear programming)

:::example Maximise a linear objective
Maximise 3x + 2y subject to x + y ≤ 4, x ≤ 3, x ≥ 0, y ≥ 0.

**Solution.** The corners are (0, 0), (3, 0), (3, 1) and (0, 4). Values: 0, 9, **11**, 8. The maximum is **11 at (3, 1)**.
:::

:::trick
In a multiple-choice optimization question, the answer is usually where two quantities are equal or at a boundary. Test the options instead of solving fully.
:::

## Practice

**Q1.** Two positive numbers add to 20. What is their largest possible product? **Answer: 100** (10 × 10).

**Q2.** Minimum of x² − 6x + 14? **Answer: 5** (at x = 3).

**Q3.** A rectangle has perimeter 40 cm. What is its largest area? **Answer: 100 cm²** (a 10 × 10 square).

:::practice aptitude
Practise optimization questions in the Aptitude Trainer.
:::
