---
title: Cognitive practice (games, number series and quick maths)
summary: Practice questions for the skills in IBM's cognitive games, plus number series and quick maths from IBM's older test format, with answers checked by computation.
takeaways:
- Mental arithmetic with correct precedence is the core skill for the number games
- Shortest paths and rotations become easy once you learn to count and track one cell
- Number series and quick maths still help, and appear in some drives
---
These questions practise the skills in IBM's cognitive games. The real games are interactive and timed, but the thinking is the same. Every answer was checked by computation: expressions evaluated, paths searched and rotations applied by a program.

## Number bubbles

**Q1.** Target **12**. Which bubbles should you pop? 3 × 4 · 20 − 7 · 36 ÷ 3 · 5 + 6 · 2 × 2 × 3 · 15 − 2

**Answer: 3 × 4, 36 ÷ 3 and 2 × 2 × 3.** The others are 13, 11 and 13.

**Q2.** Pop these bubbles from smallest to largest: 7 × 3 · 50 ÷ 2 · 4 × 4 + 2 · 30 − 11 · 9 + 13

**Answer: 4 × 4 + 2 (18), 30 − 11 (19), 7 × 3 (21), 9 + 13 (22), 50 ÷ 2 (25).**

**Q3.** Find the value of each: 2 + 3 × 4 · (2 + 3) × 4 · 18 − 6 ÷ 2 · 8 × 2 − 1

**Answer: 14, 20, 15 and 15.** Multiplication and division come first unless brackets say otherwise. Two bubbles share a value, which games use as a trap.

## Shortest path

In each grid, **S** is the start, **E** is the goal, **#** is a wall and **.** is open. You move one square at a time up, down, left or right. What is the fewest number of moves?

**Q4.**

```text
S . . # .
. . # # .
. . . . .
# . # . E
```

**Answer: 7.** For example: down 2, right 3 along the open middle row, then down 1 and right 1. The goal is 3 rows down and 4 columns across, so 7 is the least possible.

**Q5.**

```text
S # . . .
. # . # .
. . . # E
```

**Answer: 10.** Go down 2, right 2, up 2, right 2, then down 2. The walls force you to zigzag.

**Q6.**

```text
S . #
. # #
. . E
```

**Answer: 4.** Down 2, then right 2.

## Rotation

Each grid shows filled cells (X) and empty cells (.).

```text
X . .
X X .
. . .
```

**Q7.** What does the grid look like after a 90° clockwise rotation?

**Answer:**

```text
. X X
. X .
. . .
```

The left column (X, X, .) becomes the top row read from the bottom up: ., X, X.

**Q8.** What does it look like after a 180° rotation?

**Answer:**

```text
. . .
. X X
. . X
```

**Q9.** What does it look like after a 270° clockwise rotation (90° anticlockwise)?

**Answer:**

```text
. . .
. X .
X X .
```

## Verbal true or false

Read the text, then decide: **true**, **false** or **cannot say**.

> All interns at the lab must complete safety training before using the equipment. Priya is an intern who joined on Monday. Training sessions run only on Wednesdays.

**Q10.** Priya could use the equipment on Monday, the day she joined.

**Answer: False.** She must complete training first, and training runs only on Wednesdays.

**Q11.** Priya has completed safety training.

**Answer: Cannot say.** The text does not say whether she has done it yet.

**Q12.** Some people at the lab must complete safety training.

**Answer: True.** All interns must, and Priya is an intern.

## Number series

These appear in IBM's older test format and are still good practice for the number games.

**Q13.** 2, 5, 10, 17, 26, ?

**Answer: 37.** n² + 1 for n = 1, 2, 3, …

**Q14.** 1, 3, 7, 15, 31, ?

**Answer: 63.** Each term is double the previous one plus 1 (2ⁿ − 1).

**Q15.** 1, 1, 2, 3, 5, 8, 13, ?

**Answer: 21.** Each term is the sum of the two before it (Fibonacci).

**Q16.** 1, 8, 27, 64, 125, ?

**Answer: 216.** Cubes: 6³.

**Q17.** 10, 2, 15, 4, 20, 6, 25, ?

**Answer: 8.** Two series alternate: 10, 15, 20, 25 and 2, 4, 6, 8.

## Quick maths

**Q18.** What is 15% of 480?

**Answer: 72.**

**Q19.** Pipe A fills a tank in 12 hours and pipe B in 15 hours; pipe C empties it in 20 hours. With all three open, how long does the tank take to fill?

**Answer: 10 hours.** 1/12 + 1/15 − 1/20 = (5 + 4 − 3)/60 = 1/10.

**Q20.** A car goes from A to B at 60 km/h and returns at 40 km/h. What is its average speed for the round trip?

**Answer: 48 km/h.** For equal distances, average speed = 2 × 60 × 40 / (60 + 40).

**Q21.** Find the compound interest on ₹8,000 at 10% per year for 2 years.

**Answer: ₹1,680.** 8,000 × 1.21 = 9,680.

**Q22.** ₹1,800 is shared in the ratio 4 : 5. What is the smaller share?

**Answer: ₹800.** 4/9 of 1,800.

:::tip
For speed in the number games, practise mental arithmetic daily for 10 minutes: times tables, squares, and quick percentages such as 10%, 15% and 25%.
:::

:::practice aptitude sets=games,numbers
Practise number series and quick maths in the Aptitude Trainer.
:::
