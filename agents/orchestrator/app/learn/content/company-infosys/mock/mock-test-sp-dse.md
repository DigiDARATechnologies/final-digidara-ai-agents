---
title: Mock test 2 — SP/DSE coding (3 problems)
summary: A three-problem coding mock at SP/DSE level (easy, medium, hard), with tested solutions and the idea behind each.
takeaways:
- Give yourself 3 hours, as in the real test
- Fully solve problem 1 before moving on
- Compare your solution's complexity with the one given
---
## How to take this test

- **3 problems in 3 hours**, in any language.
- Write your own test cases before looking at the solutions.
- Roughly: one full solution is DSE level, two or more is SP level (as reported).

The problems are written in the Infosys style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

## The problems

:::example Problem 1 (easy): Even digit sums
Count the numbers from a to b (inclusive) whose digits add up to an even number.

Input: `1 20` → Output: `10`
:::

:::example Problem 2 (medium): Minimum jumps
Each element of the array is the maximum jump length from that position. Starting at index 0, print the minimum number of jumps to reach the last index, or -1 if it cannot be reached.

Input: `5` then `2 3 1 1 4` → Output: `2` (0 → 1 → 4)
:::

:::example Problem 3 (hard): Best path in a grid
Starting at the top-left of a grid of numbers and moving only right or down, print the largest total you can collect on the way to the bottom-right.

Input: `3 3` then rows `1 3 1`, `1 5 1`, `4 2 1` → Output: `12` (1 → 3 → 5 → 2 → 1)
:::

---

## Solutions

### Problem 1

```python
a, b = map(int, input().split())
print(sum(1 for x in range(a, b + 1) if sum(map(int, str(x))) % 2 == 0))
```

Direct counting is fine here: O((b − a) × digits). For very large ranges you would need digit DP, which SP interviews sometimes ask about.

### Problem 2

```python
n = int(input())
a = list(map(int, input().split()))
jumps = end = far = 0
for i in range(n - 1):
    far = max(far, i + a[i])
    if i == end:
        if far <= i:
            jumps = -1
            break
        jumps += 1
        end = far
print(jumps)
```

Greedy in one pass: `far` is the farthest index reachable so far; when you reach the end of the current jump (`end`), you must jump again. If `far` cannot move past the current index, the end is unreachable. O(n).

### Problem 3

```python
r, c = map(int, input().split())
g = [list(map(int, input().split())) for _ in range(r)]
for i in range(r):
    for j in range(c):
        if i == 0 and j == 0:
            continue
        up = g[i - 1][j] if i > 0 else float("-inf")
        left = g[i][j - 1] if j > 0 else float("-inf")
        g[i][j] += max(up, left)
print(g[r - 1][c - 1])
```

Dynamic programming in place: each cell adds the better of the cell above and the cell to the left. O(r × c) time, no extra memory.

:::practice leetcode focus=advanced
Practise more SP/DSE-level problems in Coding Practice.
:::
