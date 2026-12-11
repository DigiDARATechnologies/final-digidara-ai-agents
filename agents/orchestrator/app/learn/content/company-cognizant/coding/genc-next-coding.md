---
title: GenC Next and GenC Pro coding
summary: Eight medium problems at the level reported for the GenC Next and GenC Pro coding round, using hashing, two pointers, prefix sums and binary search, with tested solutions.
takeaways:
- GenC Next and Pro need efficient solutions; brute force may time out on hidden tests
- Hash maps, two pointers, prefix sums and binary search solve most of these problems
- Be ready to explain your approach and its complexity in the interview
---
These problems match the higher tracks, **GenC Next** and **GenC Pro**, which candidates report as harder than GenC and more focused on efficient code. They are written for practice, not copied from any real paper, and every solution has been tested.

:::tip
Before coding, look at the input size. If n can be 10⁵ or more, an O(n²) loop will usually time out: aim for O(n) or O(n log n).
:::

:::example Missing and repeating number
An array of n numbers from 1 to n has one number repeated and one missing. Print the repeating number, then the missing one.

Input: `5`, `3 1 3 4 5` → Output: `3 2`
:::

```python
n = int(input())
a = list(map(int, input().split()))
seen = set()
repeating = None
for x in a:
    if x in seen:
        repeating = x
    seen.add(x)
missing = n * (n + 1) // 2 - (sum(a) - repeating)
print(repeating, missing)
```

Find the repeat with a set, then use the formula n(n + 1)/2 for the expected sum to find the missing value.

:::example Container with most water
Lines of the given heights stand at positions 0 to n − 1. Print the largest area of water two lines can hold.

Input: `9`, `1 8 6 2 5 4 8 3 7` → Output: `49`
:::

```python
n = int(input())
h = list(map(int, input().split()))
lo, hi = 0, n - 1
best = 0
while lo < hi:
    best = max(best, (hi - lo) * min(h[lo], h[hi]))
    if h[lo] < h[hi]:
        lo += 1
    else:
        hi -= 1
print(best)
```

Start with the widest pair and move the shorter line inwards: only a taller line can make a bigger area. O(n).

:::example Subarrays with sum k
Print how many contiguous subarrays add up to k (the array may contain negative numbers).

Input: `5 3`, `1 2 3 -3 3` → Output: `5`
:::

```python
n, k = map(int, input().split())
a = list(map(int, input().split()))
count = {0: 1}
prefix = answer = 0
for x in a:
    prefix += x
    answer += count.get(prefix - k, 0)
    count[prefix] = count.get(prefix, 0) + 1
print(answer)
```

A subarray sums to k when prefix − k appeared earlier. Count earlier prefixes in a dictionary. A sliding window does not work with negatives.

:::example Fewest currency notes
Using notes of 2000, 500, 200, 100, 50, 20, 10, 5, 2 and 1, print the fewest notes for an amount as `note x count`.

Input: `2788` → Output: `2000x1 500x1 200x1 50x1 20x1 10x1 5x1 2x1 1x1`
:::

```python
amount = int(input())
notes = [2000, 500, 200, 100, 50, 20, 10, 5, 2, 1]
used = []
for note in notes:
    if amount >= note:
        used.append(f"{note}x{amount // note}")
        amount %= note
print(" ".join(used))
```

Taking the biggest note first is optimal for these Indian denominations. Skip notes that are not used.

:::example Search a sorted matrix
Each row and each column of the matrix is sorted. Print `Found` if the target is present, else `Not found`. The first line is rows, columns and target.

Input: `3 4 5` then `1 4 7 11`, `2 5 8 12`, `3 6 9 16` → `Found`; target `10` → `Not found`
:::

```python
r, c, target = map(int, input().split())
m = [list(map(int, input().split())) for _ in range(r)]
i, j = 0, c - 1
found = False
while i < r and j >= 0:
    if m[i][j] == target:
        found = True
        break
    if m[i][j] > target:
        j -= 1
    else:
        i += 1
print("Found" if found else "Not found")
```

Start at the top-right corner: if it is too big, move left; if too small, move down. O(r + c).

:::example Longest palindrome from letters
Print the length of the longest palindrome you can build using the letters of the string.

Input: `abccccdd` → Output: `7` (for example `dccaccd`)
:::

```python
s = input().strip()
count = {}
for ch in s:
    count[ch] = count.get(ch, 0) + 1
length = sum(c // 2 * 2 for c in count.values())
if any(c % 2 for c in count.values()):
    length += 1
print(length)
```

Every pair of a letter can go on both sides. One leftover odd letter can sit in the middle.

:::example Find a peak
Print the index of an element that is larger than its neighbours (any peak; assume neighbours differ).

Input: `4`, `1 2 3 1` → Output: `2`
:::

```python
n = int(input())
a = list(map(int, input().split()))
lo, hi = 0, n - 1
while lo < hi:
    mid = (lo + hi) // 2
    if a[mid] < a[mid + 1]:
        lo = mid + 1
    else:
        hi = mid
print(lo)
```

If the next element is bigger, a peak lies to the right; otherwise it is here or to the left. Binary search gives O(log n).

:::example Row of Pascal's triangle
Print row n of Pascal's triangle (row 0 is `1`).

Input: `4` → Output: `1 4 6 4 1`
:::

```python
n = int(input())
row = [1]
for k in range(1, n + 1):
    row.append(row[-1] * (n - k + 1) // k)
print(*row)
```

Each value is the previous one × (n − k + 1) / k, so you do not need to build earlier rows.

:::interview
GenC Next interviewers often ask how you solved the coding problems. Know the brute-force idea, the faster idea and the complexity of both for every problem above.
:::

:::practice leetcode focus=advanced
Practise medium problems in Coding Practice.
:::
