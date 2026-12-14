---
title: Conditional statements and loops
summary: if–elif–else, switch, for and while loops, break and continue, nested loops, and counting how many times a loop body runs.
agent_category: Technical Aptitude
agent_topic:
- Conditional Statements
- Loops
takeaways:
- Only the first true branch of an if–elif chain runs
- range(a, b, s) stops before b
- Nested loops multiply: an outer loop of n and inner of m run the body n × m times
---
## Conditionals

```python
marks = 72
if marks >= 90:
    grade = "A"
elif marks >= 70:
    grade = "B"
elif marks >= 50:
    grade = "C"
else:
    grade = "F"
print(grade)   # B
```

:::warning
In C and Java, a `switch` without `break` **falls through** into the next case.
:::

## Loops

| Loop | Use |
| --- | --- |
| for | known number of steps, or each item in a collection |
| while | repeat until a condition becomes false |
| do-while (C, Java) | runs at least once |

:::example range
`list(range(2, 11, 3))` → **[2, 5, 8]**. `range(5, 0, -2)` → **5, 3, 1**.
:::

:::example break and continue
```python
for i in range(1, 10):
    if i % 2 == 0:
        continue
    if i > 7:
        break
    print(i, end=" ")
```
**Output:** `1 3 5 7`
:::

:::example Counting iterations
```python
count = 0
for i in range(4):
    for j in range(i):
        count += 1
print(count)
```
**Solution.** Inner runs 0 + 1 + 2 + 3 = **6** times.
:::

:::example while
```python
n, steps = 100, 0
while n > 1:
    n //= 2
    steps += 1
print(steps)
```
**Solution.** 100 → 50 → 25 → 12 → 6 → 3 → 1: **6** steps (about log₂ n).
:::

## Practice

**Q1.** How many times does `for i in range(3, 20, 4)` run? **Answer: 5** (3, 7, 11, 15, 19).

**Q2.** Output: `x = 5` then `while x > 0: x -= 2` then `print(x)`. **Answer: −1.**

**Q3.** Sum of i for i in range(1, 101) where i % 10 == 0? **Answer: 550.**

:::practice leetcode
Practise loop problems with the coding agent.
:::
