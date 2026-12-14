---
title: Arrays and strings
summary: Indexing, slicing, traversal, 2D arrays, common array algorithms (max, reverse, prefix sums, two pointers) and string operations such as reversing, palindromes and counting characters.
agent_category: Technical Aptitude
agent_topic:
- Arrays
- Strings
takeaways:
- Indexes start at 0; the last index is n − 1 (Python also allows −1)
- s[a:b] includes a and excludes b; s[::-1] reverses
- Strings are immutable in Python and Java: operations return new strings
---
## Arrays

| Operation | Time |
| --- | --- |
| Access by index | O(1) |
| Search (unsorted) | O(n) |
| Insert or delete at the end | O(1) amortised |
| Insert or delete in the middle | O(n) |

:::example Slicing
```python
a = [10, 20, 30, 40, 50]
print(a[1:4], a[-2], a[::2])
```
**Output:** `[20, 30, 40] 40 [10, 30, 50]`
:::

:::example 2D array address (row-major)
An int array A[5][4] starts at address 1000; each int is 4 bytes. Address of A[2][3]?

**Solution.** 1000 + (2 × 4 + 3) × 4 = **1044**.
:::

## Common patterns

```python
# Two pointers: reverse in place
def reverse(a):
    i, j = 0, len(a) - 1
    while i < j:
        a[i], a[j] = a[j], a[i]
        i += 1
        j -= 1

# Prefix sums: sum of a[l..r] in O(1) after O(n) setup
prefix = [0]
for x in [3, 1, 4, 1, 5]:
    prefix.append(prefix[-1] + x)
print(prefix[4] - prefix[1])   # 1 + 4 + 1 = 6
```

## Strings

| Task | Python |
| --- | --- |
| Length | len(s) |
| Reverse | s[::-1] |
| Upper / lower | s.upper(), s.lower() |
| Split / join | s.split(","), "-".join(parts) |
| Find | s.find("x") (−1 if absent) |
| Count | s.count("a") |

:::example Palindrome
```python
s = "Madam"
t = s.lower()
print(t == t[::-1])
```
**Output:** `True`
:::

:::example Character frequency
```python
from collections import Counter
print(Counter("banana").most_common(1))
```
**Output:** `[('a', 3)]`
:::

## Practice

**Q1.** Output of `"hello"[1:4]`? **Answer: ell.**

**Q2.** Output of `print("a,b,,c".split(","))`? **Answer: ['a', 'b', '', 'c'].**

**Q3.** Time to find the maximum in an unsorted array of n items? **Answer: O(n).**

:::practice leetcode
Practise array and string problems with the coding agent.
:::
