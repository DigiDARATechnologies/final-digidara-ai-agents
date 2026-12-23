---
title: Grid puzzles and grid shifting
agent_category: Logical Reasoning
agent_topic:
- Grid Shifting & Cubes
- Linear & Circular Grid Puzzles
summary: Find the missing number in a grid by row, column or diagonal rules, and track symbols that shift around a grid step by step.
takeaways:
- Check rows first, then columns, then diagonals
- Common rules: a + b = c, a × b = c, sum of a row constant, squares
- For shifting, count moves modulo the number of cells in the loop
---
## Missing number in a grid

:::example Row rule
| 2 | 3 | 5 |
| --- | --- | --- |
| 4 | 5 | 9 |
| 6 | ? | 13 |

**Solution.** In each row, first + second = third. 6 + ? = 13 → **7**.
:::

:::example Column rule
| 2 | 3 | 4 |
| --- | --- | --- |
| 4 | 9 | 16 |
| 8 | 27 | ? |

**Solution.** Each column is n, n², n³. 4³ = **64**.
:::

:::example Constant sum
| 8 | 1 | 6 |
| --- | --- | --- |
| 3 | 5 | 7 |
| 4 | ? | 2 |

**Solution.** Every row and column adds to 15 (a magic square). 4 + ? + 2 = 15 → **9**.
:::

## Grid shifting

In shifting questions, symbols move around the grid by a fixed rule each step.

:::formula
Outer ring of a 3 × 3 grid has 8 cells.
Position after n moves of k cells = (start + n × k) mod 8
:::

:::example Moving star
A star starts in the top-left cell and moves 2 cells clockwise round the outer ring each step. Where is it after 5 steps?

**Solution.** Moves = 10 cells = one full round (8) + 2. Two cells clockwise from top-left is **top-right**.
:::

:::example Two symbols
A circle moves 1 cell clockwise and a square moves 3 cells anticlockwise each step, both on the outer ring, starting in the same corner. After how many steps do they meet again?

**Solution.** Each step they separate by 1 + 3 = 4 cells. They meet when the total is a multiple of 8: after **2 steps**.
:::

## Practice

**Q1.** Grid rows: (3, 4, 12), (5, 2, 10), (6, 3, ?). **Answer: 18** (product).

**Q2.** A dot moves 3 cells clockwise on the outer ring of a 3 × 3 grid each step. After 8 steps, where is it? **Answer: back at the start** (24 cells = 3 rounds).

:::practice aptitude
Practise grid puzzles in the Aptitude Trainer.
:::
