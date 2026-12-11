---
title: Wipro coding practice (medium)
summary: Eight medium problems on strings, matrices and arrays, the level of the second Wipro coding question, with tested Python solutions.
takeaways:
- The second Wipro problem is usually a medium string, matrix or array problem
- Think about edge cases: empty results, duplicates, k = 0
- A clean O(n) or O(n log n) solution passes the large hidden tests
---
These problems match the level of the second (medium) Wipro coding question. They are written in the Wipro style for practice and are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Longest palindromic substring
Print the longest substring that reads the same both ways. If there is a tie, print the first one.

Input: `babad` → Output: `bab`; `cbbd` → `bb`
:::

```python
s = input().strip()
best = ""
for center in range(len(s)):
    for lo, hi in ((center, center), (center, center + 1)):
        while lo >= 0 and hi < len(s) and s[lo] == s[hi]:
            lo -= 1
            hi += 1
        if hi - lo - 1 > len(best):
            best = s[lo + 1:hi]
print(best)
```

Expand around each centre: both a single character (odd length) and a gap between two characters (even length). O(n²) time, O(1) space.

:::example Rotate a matrix by 90°
Rotate an n × n matrix 90° clockwise.

Input: `3` then `1 2 3`, `4 5 6`, `7 8 9` → Output: `7 4 1`, `8 5 2`, `9 6 3`
:::

```python
n = int(input())
m = [list(map(int, input().split())) for _ in range(n)]
rotated = [list(row) for row in zip(*m[::-1])]
for row in rotated:
    print(*row)
```

Reverse the rows, then transpose. In Java or C++, transpose in place, then reverse each row.

:::example K-th smallest element
Print the k-th smallest element of the array.

Input: `6 3`, `7 10 4 3 20 15` → Output: `7`
:::

```python
import heapq
n, k = map(int, input().split())
a = list(map(int, input().split()))
print(heapq.nsmallest(k, a)[-1])
```

Sorting is O(n log n). A heap of size k gives O(n log k), which is the answer interviewers look for.

:::example Union and intersection
Print the union of two arrays on one line and their intersection on the next (sorted, no duplicates). Print -1 if the intersection is empty.

Input: `1 2 4 5 6`, `2 3 5 7` → Output: `1 2 3 4 5 6 7`, `2 5`
:::

```python
a = list(map(int, input().split()))
b = list(map(int, input().split()))
print(*sorted(set(a) | set(b)))
common = sorted(set(a) & set(b))
print(*common if common else [-1])
```

Sets make this short. If the arrays are already sorted, a two-pointer merge does it in O(n + m) without extra memory.

:::example Word frequency
Count each word (ignoring case). Print words by count, highest first; break ties alphabetically.

Input: `the cat and the hat and the bat` → Output: `the 3`, `and 2`, `bat 1`, `cat 1`, `hat 1`
:::

```python
words = input().lower().split()
count = {}
for w in words:
    count[w] = count.get(w, 0) + 1
for w, c in sorted(count.items(), key=lambda kv: (-kv[1], kv[0])):
    print(w, c)
```

Sorting by the key `(-count, word)` gives highest count first and alphabetical order for ties.

:::example Equilibrium index
Print the first index where the sum of elements on the left equals the sum on the right, or -1.

Input: `7`, `-7 1 5 2 -4 3 0` → Output: `3`
:::

```python
n = int(input())
a = list(map(int, input().split()))
total = sum(a)
left = 0
answer = -1
for i, x in enumerate(a):
    if left == total - left - x:
        answer = i
        break
    left += x
print(answer)
```

Keep a running left sum; the right sum is total − left − current. One pass, O(n).

:::example Pairs with difference k
Count distinct value pairs (x, x + k) in the array.

Input: `5 2`, `1 5 3 4 2` → Output: `3` (pairs 1-3, 3-5, 2-4); `4 0`, `1 1 2 2` → `2`
:::

```python
from collections import Counter
n, k = map(int, input().split())
count = Counter(map(int, input().split()))
if k == 0:
    print(sum(1 for c in count.values() if c > 1))
else:
    print(sum(1 for x in count if x + k in count))
```

k = 0 is the trap: then a pair needs a value that appears at least twice. Testing it caught a bug in our first version.

:::example Caesar cipher
Shift each letter k places forward, wrapping from z to a. Keep case; leave other characters unchanged.

Input: `Hello, World` and `3` → Output: `Khoor, Zruog`
:::

```python
s = input()
k = int(input())
out = []
for ch in s:
    if ch.isupper():
        out.append(chr((ord(ch) - 65 + k) % 26 + 65))
    elif ch.islower():
        out.append(chr((ord(ch) - 97 + k) % 26 + 97))
    else:
        out.append(ch)
print("".join(out))
```

`% 26` handles the wrap-around, and also any k larger than 26.

:::tip
Before coding, write two lines: the idea and its complexity. If you can only think of an O(n²) idea, code it anyway: it passes the smaller test cases and earns partial marks.
:::

:::practice leetcode focus=arrays
Practise medium problems in Coding Practice.
:::
