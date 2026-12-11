---
title: Wipro Turbo coding (advanced)
summary: Eight harder problems for candidates aiming at the higher-paying Wipro Turbo role, using merge sort, two pointers, sliding window, dynamic programming and backtracking.
takeaways:
- Turbo coding needs efficient solutions, not just correct ones
- Learn the patterns: sliding window, two pointers, DP tables and backtracking
- State the time complexity of your solution in the interview
---
Wipro **Turbo** offers a higher package and is reported to need stronger coding scores and harder interview questions. These problems are at that level. They are written for practice, not copied from any real paper, and every solution has been tested.

:::example Count inversions
Count pairs (i, j) with i < j and a[i] > a[j].

Input: `5`, `2 4 1 3 5` → Output: `3`
:::

```python
def sort_count(a):
    if len(a) <= 1:
        return a, 0
    mid = len(a) // 2
    left, x = sort_count(a[:mid])
    right, y = sort_count(a[mid:])
    merged, inv, i, j = [], x + y, 0, 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:
            merged.append(left[i])
            i += 1
        else:
            merged.append(right[j])
            inv += len(left) - i
            j += 1
    merged += left[i:] + right[j:]
    return merged, inv

n = int(input())
a = list(map(int, input().split()))
print(sort_count(a)[1])
```

While merging in merge sort, when an element from the right half is smaller, it forms an inversion with every remaining element on the left. O(n log n) instead of O(n²).

:::example Longest consecutive sequence
Print the length of the longest run of consecutive integers (in any order in the array).

Input: `6`, `100 4 200 1 3 2` → Output: `4` (1, 2, 3, 4)
:::

```python
n = int(input())
s = set(map(int, input().split()))
best = 0
for x in s:
    if x - 1 not in s:
        length = 1
        while x + length in s:
            length += 1
        best = max(best, length)
print(best)
```

Only start counting from x when x − 1 is not in the set. Each number is then visited at most twice: O(n).

:::example Trapping rain water
Bar heights are given. Print how many units of water are trapped after rain.

Input: `12`, `0 1 0 2 1 0 1 3 2 1 2 1` → Output: `6`
:::

```python
n = int(input())
h = list(map(int, input().split()))
lo, hi = 0, n - 1
left_max = right_max = water = 0
while lo < hi:
    if h[lo] < h[hi]:
        left_max = max(left_max, h[lo])
        water += left_max - h[lo]
        lo += 1
    else:
        right_max = max(right_max, h[hi])
        water += right_max - h[hi]
        hi -= 1
print(water)
```

Two pointers: the smaller side decides the water level, so move it inwards, adding `max so far − height`. O(n) time, O(1) space.

:::example Maximum sum of k consecutive elements
Print the largest sum of any k consecutive elements.

Input: `6 3`, `2 1 5 1 3 2` → Output: `9` (5 + 1 + 3)
:::

```python
n, k = map(int, input().split())
a = list(map(int, input().split()))
window = sum(a[:k])
best = window
for i in range(k, n):
    window += a[i] - a[i - k]
    best = max(best, window)
print(best)
```

Sliding window: add the new element and subtract the one that leaves. O(n) instead of O(n·k).

:::example Coin change (number of ways)
Print the number of ways to make the amount using unlimited coins of the given values.

Input: `3 5`, `1 2 5` → Output: `4`
:::

```python
n, amount = map(int, input().split())
coins = list(map(int, input().split()))
ways = [1] + [0] * amount
for c in coins:
    for v in range(c, amount + 1):
        ways[v] += ways[v - c]
print(ways[amount])
```

Looping over coins on the outside counts combinations, not orderings (1 + 2 + 2 is counted once).

:::example Longest palindromic subsequence
Print the length of the longest subsequence that is a palindrome (characters need not be adjacent).

Input: `bbbab` → Output: `4` (bbbb)
:::

```python
s = input().strip()
n = len(s)
dp = [[0] * n for _ in range(n)]
for i in range(n - 1, -1, -1):
    dp[i][i] = 1
    for j in range(i + 1, n):
        if s[i] == s[j]:
            dp[i][j] = dp[i + 1][j - 1] + 2
        else:
            dp[i][j] = max(dp[i + 1][j], dp[i][j - 1])
print(dp[0][n - 1])
```

dp[i][j] is the answer for s[i..j]. If the ends match, add 2 to the inside; otherwise take the better of dropping one end. O(n²).

:::example N-Queens
Print the number of ways to place n queens on an n × n board so that no two attack each other.

Input: `4` → Output: `2`; `8` → `92`
:::

```python
n = int(input())
count = 0
cols, d1, d2 = set(), set(), set()
def place(row):
    global count
    if row == n:
        count += 1
        return
    for c in range(n):
        if c in cols or row - c in d1 or row + c in d2:
            continue
        cols.add(c); d1.add(row - c); d2.add(row + c)
        place(row + 1)
        cols.remove(c); d1.remove(row - c); d2.remove(row + c)
place(0)
print(count)
```

Backtracking row by row. Sets of used columns and diagonals (r − c and r + c) give O(1) safety checks.

:::example Word break
Print `Yes` if the string can be split into words from the dictionary.

Input: `applepenapple` and `apple pen` → Output: `Yes`; `catsandog` and `cats dog sand and cat` → `No`
:::

```python
s = input().strip()
words = set(input().split())
ok = [True] + [False] * len(s)
for i in range(1, len(s) + 1):
    for j in range(i):
        if ok[j] and s[j:i] in words:
            ok[i] = True
            break
print("Yes" if ok[len(s)] else "No")
```

ok[i] is true if the first i characters can be split. It is a classic DP question in Turbo interviews.

:::interview
Turbo interviewers often ask you to improve your solution: "Can you do it in O(n)?" or "Can you reduce the memory?" Know the brute force and the optimal version of every problem above.
:::

:::practice leetcode focus=advanced
Practise harder problems in Coding Practice.
:::
