---
title: HCLTech coding practice (medium)
summary: Eight medium problems using hash maps, stacks, sorting, sliding windows and matrices, for higher scores in the coding section and the technical interview.
takeaways:
- Hash maps, stacks and two pointers solve most medium problems
- Interviewers ask you to explain the time complexity of your code
- Test empty, single-element and all-equal inputs
---
These problems are a step above the basics and are popular in HCLTech technical interviews. They are written for practice, not copied from any real paper, and every solution has been tested.

:::example First non-repeating character
Print the first character that appears only once, or -1.

Input: `swiss` → `w`; `aabb` → `-1`
:::

```python
s = input().strip()
count = {}
for ch in s:
    count[ch] = count.get(ch, 0) + 1
answer = next((ch for ch in s if count[ch] == 1), "-1")
print(answer)
```

Count first, then scan the string again in order. Two passes, O(n).

:::example Balanced brackets
Print `Balanced` if every bracket in the string is closed in the right order, otherwise `Not balanced`.

Input: `{[()]}` → `Balanced`; `([)]` → `Not balanced`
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
print("Balanced" if ok and not stack else "Not balanced")
```

Push opening brackets; each closing bracket must match the top of the stack. At the end the stack must be empty.

:::example Next greater element
For each element, print the first larger element to its right, or -1.

Input: `5`, `4 5 2 10 8` → Output: `5 10 10 -1 -1`
:::

```python
n = int(input())
a = list(map(int, input().split()))
result = [-1] * n
stack = []
for i, x in enumerate(a):
    while stack and a[stack[-1]] < x:
        result[stack.pop()] = x
    stack.append(i)
print(*result)
```

A stack of indices still waiting for an answer gives O(n), because each index is pushed and popped once.

:::example Merge overlapping intervals
Merge all overlapping intervals and print them in order.

Input: `4` then `1 3`, `8 10`, `2 6`, `15 18` → Output: `1 6`, `8 10`, `15 18`
:::

```python
n = int(input())
intervals = sorted(tuple(map(int, input().split())) for _ in range(n))
merged = [list(intervals[0])]
for start, end in intervals[1:]:
    if start <= merged[-1][1]:
        merged[-1][1] = max(merged[-1][1], end)
    else:
        merged.append([start, end])
for start, end in merged:
    print(start, end)
```

Sort by start time; then each interval either extends the last merged one or starts a new one.

:::example Longest substring without repeats
Print the length of the longest substring with no repeated character.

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

Sliding window: when a character repeats inside the window, move the start just past its last position. `abba` tests that the start never moves backwards.

:::example Subarray with a given sum
The array has positive numbers. Print the 1-based start and end of the first subarray that adds up to the target, or -1.

Input: `5 12`, `1 2 3 7 5` → Output: `2 4` (2 + 3 + 7)
:::

```python
n, target = map(int, input().split())
a = list(map(int, input().split()))
lo = total = 0
answer = "-1"
for hi in range(n):
    total += a[hi]
    while total > target and lo < hi:
        total -= a[lo]
        lo += 1
    if total == target:
        answer = f"{lo + 1} {hi + 1}"
        break
print(answer)
```

With positive numbers, a window that is too large only needs to shrink from the left. O(n).

:::example Group anagrams
Group words that are anagrams of each other, in order of first appearance.

Input: `eat tea tan ate nat bat` → Output: `eat tea ate`, `tan nat`, `bat`
:::

```python
words = input().split()
groups = {}
for w in words:
    groups.setdefault("".join(sorted(w)), []).append(w)
for group in groups.values():
    print(*group)
```

Sorted letters make a key that is the same for all anagrams. Python dictionaries keep insertion order.

:::example Spiral order of a matrix
Print the elements of an r × c matrix in clockwise spiral order.

Input: `3 3` then `1 2 3`, `4 5 6`, `7 8 9` → Output: `1 2 3 6 9 8 7 4 5`
:::

```python
r, c = map(int, input().split())
m = [list(map(int, input().split())) for _ in range(r)]
out = []
top, bottom, left, right = 0, r - 1, 0, c - 1
while top <= bottom and left <= right:
    out += m[top][left:right + 1]
    top += 1
    out += [m[i][right] for i in range(top, bottom + 1)]
    right -= 1
    if top <= bottom:
        out += m[bottom][left:right + 1][::-1]
        bottom -= 1
    if left <= right:
        out += [m[i][left] for i in range(bottom, top - 1, -1)]
        left += 1
print(*out)
```

Shrink four boundaries after each side. The two `if` checks stop single rows or columns from being printed twice.

:::interview
In the technical interview, explain your idea before writing code, then walk through it with the sample input. If you can, mention a slower approach first and why yours is better.
:::

:::practice leetcode focus=arrays
Practise medium problems in Coding Practice.
:::
