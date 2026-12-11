---
title: Capgemini coding practice (Senior Analyst level)
summary: Eight medium problems at the level reported for the Senior Analyst coding round, using sliding windows, stacks, hashing and greedy ideas, with tested solutions.
takeaways:
- The Senior Analyst route expects efficient solutions, not only correct ones
- Sliding windows, Kadane's algorithm, stacks and sorting solve most of these problems
- Be ready to explain the time complexity of your solution
---
These problems are a step above the basics and match the level reported for the **Senior Analyst** route. They are written for practice, not copied from any real paper, and every solution has been tested.

:::tip
Check the input size before choosing an approach. For n up to about 10⁵, aim for O(n) or O(n log n); nested loops will usually time out.
:::

:::example Longest substring without repeating characters
Print the length of the longest substring with all different characters.

Input: `abcabcbb` → `3`; `pwwkew` → `3`; `abba` → `2`
:::

```python
s = input().strip()
last = {}
start = best = 0
for i, ch in enumerate(s):
    if ch in last and last[ch] >= start:
        start = last[ch] + 1
    last[ch] = i
    best = max(best, i - start + 1)
print(best)
```

Keep a window and the last position of each character. When a character repeats inside the window, move the start past its last position. O(n). `abba` checks that the start never moves backwards.

:::example Maximum subarray sum
Print the largest sum of a contiguous subarray.

Input: `9`, `-2 1 -3 4 -1 2 1 -5 4` → Output: `6` (4 − 1 + 2 + 1)
:::

```python
n = int(input())
a = list(map(int, input().split()))
best = current = a[0]
for x in a[1:]:
    current = max(x, current + x)
    best = max(best, current)
print(best)
```

Kadane's algorithm: at each element, either extend the current subarray or start fresh. Starting from the first element (not 0) handles all-negative arrays.

:::example Majority element
Print the value that appears more than n/2 times, or -1 if there is none.

Input: `5`, `2 2 1 1 2` → `2`; `1 2 3` → `-1`
:::

```python
n = int(input())
a = list(map(int, input().split()))
candidate, votes = None, 0
for x in a:
    if votes == 0:
        candidate = x
    votes += 1 if x == candidate else -1
print(candidate if a.count(candidate) > n // 2 else -1)
```

The Boyer–Moore voting algorithm finds a candidate in O(1) space. A final count is needed, because the candidate is only guaranteed correct if a majority exists.

:::example Rotate a matrix 90° clockwise
Print an n × n matrix rotated 90 degrees clockwise.

Input: `3` then `1 2 3`, `4 5 6`, `7 8 9` → Output: `7 4 1`, `8 5 2`, `9 6 3`
:::

```python
n = int(input())
m = [list(map(int, input().split())) for _ in range(n)]
for row in zip(*m[::-1]):
    print(*row)
```

Reversing the rows and then transposing gives a clockwise rotation. In C or Java, transpose in place and then reverse each row.

:::example Balanced brackets
Print `Yes` if every bracket `()`, `[]`, `{}` is closed in the right order, else `No`. Other characters are ignored.

Input: `{[()]}` → `Yes`; `([)]` → `No`; `((` → `No`
:::

```python
s = input().strip()
pairs = {")": "(", "]": "[", "}": "{"}
stack = []
ok = True
for ch in s:
    if ch in "([{":
        stack.append(ch)
    elif ch in pairs:
        if not stack or stack.pop() != pairs[ch]:
            ok = False
            break
print("Yes" if ok and not stack else "No")
```

Push opening brackets on a stack; each closing bracket must match the top. At the end the stack must be empty.

:::example First non-repeating character
Print the first character that appears exactly once, or -1.

Input: `swiss` → `w`; `aabb` → `-1`
:::

```python
s = input().strip()
count = {}
for ch in s:
    count[ch] = count.get(ch, 0) + 1
print(next((ch for ch in s if count[ch] == 1), -1))
```

Count all characters first, then scan the string again in order. Two passes, O(n).

:::example Best time to buy and sell
Given daily prices, print the largest profit from one buy followed by one later sell, or 0.

Input: `6`, `7 1 5 3 6 4` → Output: `5` (buy at 1, sell at 6)
:::

```python
n = int(input())
prices = list(map(int, input().split()))
lowest = prices[0]
best = 0
for p in prices[1:]:
    best = max(best, p - lowest)
    lowest = min(lowest, p)
print(best)
```

Track the lowest price so far; each day, the best profit is today's price minus that lowest price. O(n).

:::example Merge overlapping intervals
Merge all overlapping intervals and print them in order.

Input: `4` then `1 3`, `2 6`, `8 10`, `15 18` → Output: `1 6`, `8 10`, `15 18`
:::

```python
n = int(input())
intervals = sorted(tuple(map(int, input().split())) for _ in range(n))
merged = [list(intervals[0])]
for s, e in intervals[1:]:
    if s <= merged[-1][1]:
        merged[-1][1] = max(merged[-1][1], e)
    else:
        merged.append([s, e])
for s, e in merged:
    print(s, e)
```

Sort by start. If the next interval starts before the current one ends, extend it; otherwise start a new one. Touching intervals such as `1 4` and `4 5` merge.

:::interview
In the Senior Analyst interview, you may be asked to explain or improve one of your solutions. Know the brute-force idea, the faster idea and the complexity of both for every problem above.
:::

:::practice leetcode focus=advanced
Practise medium problems in Coding Practice.
:::
