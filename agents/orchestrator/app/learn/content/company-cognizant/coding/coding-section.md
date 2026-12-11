---
title: Cognizant coding section (GenC)
summary: How the Cognizant coding section works on the Automata-style platform, and eight problems in the Cognizant style with tested solutions.
takeaways:
- GenC candidates report about 2 coding problems; partial marks come from passing some test cases
- Read input exactly as described and print only the answer
- Basic arrays, strings and number problems make up most of the GenC section
---
## How the coding section works

- GenC candidates commonly report **about 2 problems in about 45 – 60 minutes** (patterns change between drives, so check your instructions page).
- Cognizant uses an **Automata-style** coding platform: you write a full program or complete a function, then it runs against **hidden test cases**.
- Marks often depend on **how many test cases pass**, so a correct but slow solution still earns something. Submit a working version first, then improve it.
- Languages usually include C, C++, Java and Python.

:::warning
Print exactly what is asked: no "Enter a number" prompts and no extra spaces or words. An extra line of text can fail every test case.
:::

The problems below are written in the Cognizant style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Odd and even position digits
Print the absolute difference between the sum of digits at odd positions (1st, 3rd, …) and the sum at even positions.

Input: `12345` → Output: `3` (1 + 3 + 5 = 9, 2 + 4 = 6)
:::

```python
s = input().strip()
odd = sum(int(s[i]) for i in range(0, len(s), 2))
even = sum(int(s[i]) for i in range(1, len(s), 2))
print(abs(odd - even))
```

Read the number as a string so you can use positions directly. Positions start at 1 in the problem, but at index 0 in code.

:::example Longest word
Print the longest word in a sentence. If two words have the same length, print the first one.

Input: `Cognizant hires many freshers` → Output: `Cognizant`
:::

```python
words = input().split()
best = ""
for w in words:
    if len(w) > len(best):
        best = w
print(best)
```

Use `>` (not `>=`) so the first longest word is kept when there is a tie.

:::example FizzBuzz
For 1 to n, print `Fizz` for multiples of 3, `Buzz` for multiples of 5, `FizzBuzz` for multiples of both, and the number otherwise.

Input: `15` → the last line is `FizzBuzz`
:::

```python
n = int(input())
for i in range(1, n + 1):
    if i % 15 == 0:
        print("FizzBuzz")
    elif i % 3 == 0:
        print("Fizz")
    elif i % 5 == 0:
        print("Buzz")
    else:
        print(i)
```

Check 15 first. If you check 3 first, 15 prints only `Fizz`.

:::example Perfect square without sqrt
Print `Yes` if n is a perfect square, else `No`, without using a square-root function.

Input: `49` → `Yes`; `50` → `No`; `0` → `Yes`
:::

```python
n = int(input())
lo, hi = 0, n
found = False
while lo <= hi:
    mid = (lo + hi) // 2
    if mid * mid == n:
        found = True
        break
    if mid * mid < n:
        lo = mid + 1
    else:
        hi = mid - 1
print("Yes" if found else "No")
```

Binary search on the root is O(log n) and avoids floating-point errors that `sqrt` can give for very large numbers.

:::example Count pairs with a given sum
Print the number of index pairs (i < j) whose values add up to k.

Input: `5 6`, `1 5 7 -1 5` → Output: `3` (1 + 5, 1 + 5, 7 + −1)
:::

```python
n, k = map(int, input().split())
a = list(map(int, input().split()))
seen = {}
pairs = 0
for x in a:
    pairs += seen.get(k - x, 0)
    seen[x] = seen.get(x, 0) + 1
print(pairs)
```

For each value, add how many earlier values complete the pair. With `1 1 1 1` and k = 2 the answer is 6, which tests duplicates.

:::example Merge two sorted arrays
Two lines each hold a sorted list. Print one merged sorted list.

Input: `1 4 7` and `2 3 8 9` → Output: `1 2 3 4 7 8 9`
:::

```python
a = list(map(int, input().split()))
b = list(map(int, input().split()))
i = j = 0
out = []
while i < len(a) and j < len(b):
    if a[i] <= b[j]:
        out.append(a[i])
        i += 1
    else:
        out.append(b[j])
        j += 1
out += a[i:] + b[j:]
print(*out)
```

Two pointers give O(n + m). After the loop, add whatever is left in either list.

:::example Replace with the greatest on the right
Replace every element with the largest element to its right, and the last element with -1.

Input: `6`, `16 17 4 3 5 2` → Output: `17 5 5 5 2 -1`
:::

```python
n = int(input())
a = list(map(int, input().split()))
best = -1
for i in range(n - 1, -1, -1):
    a[i], best = best, max(best, a[i])
print(*a)
```

Walk from the right, keeping the largest value seen so far. One pass, O(n).

:::example Power of two
Print `Yes` if n is a power of two, else `No`.

Input: `64` → `Yes`; `0` → `No`
:::

```python
n = int(input())
print("Yes" if n > 0 and n & (n - 1) == 0 else "No")
```

A power of two has exactly one 1-bit, so `n & (n - 1)` is 0. The `n > 0` check handles 0, a common hidden test case.

:::tip
After the sample passes, test edge cases yourself: 0, one element, duplicates and negative numbers. Hidden test cases usually include them.
:::

:::practice leetcode focus=basics
Practise easy problems in Coding Practice.
:::
