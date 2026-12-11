---
title: Game practice (digit, switch, grid and pattern questions)
summary: Practice questions in the style of the Capgemini digit, switch, deductive and inductive games, with methods and answers checked by trying every possibility.
takeaways:
- Digit challenges have several valid answers; any one of them scores
- A switch code says, for each output position, which input position it takes
- Logic grids are solved one cell at a time from the most complete row or column
---
These questions are written to practise the skills in Capgemini's games. The real games are interactive and timed, but the thinking is the same. Every answer was checked by a program that tried all possibilities.

## Digit challenge

Fill each blank with a digit from **1 to 9**. A digit can be used **only once** in an equation.

**Q1.** □ + □ = 9

**Answer:** Any of 1 + 8, 2 + 7, 3 + 6 or 4 + 5 (or the same pairs reversed).

**Q2.** □ × □ = 12

**Answer:** 2 × 6 or 3 × 4 (or reversed). 1 × 12 is not allowed because 12 is not a single digit.

**Q3.** □ × □ − □ = 10

**Answer:** For example, 3 × 4 − 2 = 10 or 2 × 7 − 4 = 10. There are 10 valid answers in all.

**Q4.** (□ + □) × □ = 24

**Answer:** For example, (1 + 5) × 4 = 24 or (2 + 6) × 3 = 24. Start with the multiplier: 24 = 8 × 3 = 6 × 4 = 12 × 2, then split the other number into two different digits.

**Q5.** □ ÷ □ = 4 (exact division)

**Answer:** 4 ÷ 1 or 8 ÷ 2. These are the only two.

**Q6.** □ + □ + □ = 6

**Answer:** 1, 2 and 3 in any order. It is the only set of three different digits with sum 6.

**Q7.** □ × □ × □ = 24

**Answer:** 2 × 3 × 4, 1 × 4 × 6 or 1 × 3 × 8 (in any order).

**Q8.** □ × □ + □ = 20, where the first digit is smaller than the second.

**Answer:** For example, 3 × 6 + 2 = 20 or 2 × 8 + 4 = 20.

:::trick
For a digit challenge, deal with multiplication first: list the digit pairs whose product is close to the target, then see which leftover digit completes the equation.
:::

## Switch challenge

A row of four symbols goes through a **switch** and comes out in a new order. The switch is a four-digit code. Each digit says **which input position** goes into that output position.

For example, the code **2413** on the input **A B C D** gives: 1st output = 2nd input (B), 2nd = 4th (D), 3rd = 1st (A), 4th = 3rd (C). Output: **B D A C**.

**Q9.** Apply the code 3142 to A B C D.

**Answer: C A D B.**

**Q10.** Which code turns A B C D into D C B A?

**Answer: 4321.**

**Q11.** Which code turns A B C D into B C D A?

**Answer: 2341.** Every symbol moves one place to the left, and the first goes to the end.

**Q12.** A B C D passes through switch 2413 and then through switch 3142. What comes out?

**Answer: A B C D.** The first switch gives B D A C; the second switch puts every symbol back in place. The two codes undo each other.

:::tip
In the game, check the **first output symbol** against each option first. Usually only one or two codes survive, and checking one more symbol settles it.
:::

## Deductive grids

Each grid uses four symbols: ▲ (triangle), ● (circle), ■ (square) and ◆ (diamond). Every row and every column must contain each symbol **exactly once**. A blank is shown as ·.

**Q13.** Which symbol goes in the cell marked ?

| | Col 1 | Col 2 | Col 3 | Col 4 |
| --- | --- | --- | --- | --- |
| Row 1 | ▲ | ? | · | ■ |
| Row 2 | · | · | · | ● |
| Row 3 | ■ | ● | · | · |
| Row 4 | · | · | ▲ | · |

**Answer: ◆.** Row 1 needs ● and ◆ in columns 2 and 3. Column 2 already has ● (row 3), so column 2 gets ◆. The full solution is ▲◆●■ / ◆▲■● / ■●◆▲ / ●■▲◆.

**Q14.** Which symbol goes in the cell marked ?

| | Col 1 | Col 2 | Col 3 | Col 4 |
| --- | --- | --- | --- | --- |
| Row 1 | ● | · | · | · |
| Row 2 | · | · | ■ | · |
| Row 3 | · | ▲ | · | · |
| Row 4 | ? | ● | ◆ | · |

**Answer: ■.** Work through it step by step. Column 3 needs ▲ and ● in rows 1 and 3; row 3 already has ▲, so row 3 gets ● and row 1 gets ▲. Row 1 now needs ■ and ◆ in columns 2 and 4. Column 2 needs ■ and ◆ in rows 1 and 2; row 2 already has ■, so row 2 gets ◆ and row 1 gets ■. Row 2 now needs ▲ and ● in columns 1 and 4; column 1 already has ●, so row 2 column 1 is ▲. Column 1 then needs ■ and ◆ in rows 3 and 4, and row 4 already has ◆, so the ? is ■. The full solution is ●■▲◆ / ▲◆■● / ◆▲●■ / ■●◆▲.

:::remember
In a grid game you are scored on the requested cell. Find the shortest chain of reasoning to that cell instead of solving the whole grid.
:::

## Inductive patterns

**Q15.** Which set does not follow the rule of the others? 2, 4, 8 · 3, 9, 27 · 5, 10, 20 · 4, 16, 64

**Answer: 5, 10, 20.** In the other sets, each number is multiplied by the **first** number (2 × 2, 3 × 3, 4 × 4). In 5, 10, 20 each number is doubled.

**Q16.** Four figures: a square with 4 dots, a triangle with 3 dots, a pentagon with 5 dots, a hexagon with 5 dots. Which is the odd one out?

**Answer: The hexagon.** In the others, the number of dots equals the number of sides.

**Q17.** Arrows point up, right, down, left, up, right, … What is the 10th arrow?

**Answer: Right.** The pattern repeats every 4; 10 leaves remainder 2, which is the 2nd arrow.

**Q18.** Which word does not belong: Java, Python, Oracle, Ruby, Kotlin?

**Answer: Oracle.** The others are programming languages; Oracle is a company and a database.

:::practice aptitude sets=games
Build pattern and logic skills in the Aptitude Trainer.
:::
