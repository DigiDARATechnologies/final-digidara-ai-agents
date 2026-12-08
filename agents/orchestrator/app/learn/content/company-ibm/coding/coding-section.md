---
title: IBM coding test (HackerRank)
summary: How IBM's HackerRank coding assessment works, the function-stub format, and eight problems in the IBM style with tested solutions.
takeaways:
- IBM's coding test is reported on HackerRank: usually 1 – 2 problems, sometimes with a SQL question
- You often complete a given function; HackerRank reads the input and checks the return value
- Your score depends on how many hidden test cases pass
---
## How the coding test works

- IBM's coding assessment is commonly reported to run on **HackerRank**, with about **1 – 2 programming problems** in about **30 – 60 minutes** (it varies by drive and role).
- Some candidates report a **SQL query** question as well; see the **SQL coding questions** lesson.
- HackerRank often gives a **function stub** to complete. The platform reads the input, calls your function and compares the result with hidden test cases.
- You can run your code against the sample tests before submitting. **Partial marks** come from the test cases you pass.

## The function-stub format

On HackerRank, the problem might look like this in Python:

```python
def leapYear(y):
    # Write your code here
    pass
```

You fill in the body and **return** the answer; the platform's code prints it. If the problem asks you to read input and print the output yourself, the editor starts almost empty. Our solutions below read input and print, so you can run them anywhere.

:::warning
Do not change the function name or its parameters, and do not print debugging lines in the final submission. Extra output makes every test case fail.
:::

The problems below are written in the IBM style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Reverse the words
Print the words of a sentence in reverse order.

Input: `IBM hires freshers` → Output: `freshers hires IBM`
:::

```python
words = input().split()
print(" ".join(reversed(words)))
```

`split()` with no argument also removes extra spaces between words.

:::example Anagram check
Print `Yes` if the two words are anagrams (same letters, same counts), ignoring case.

Input: `listen` and `silent` → `Yes`; `aab` and `ab` → `No`
:::

```python
a = input().strip().lower()
b = input().strip().lower()
count = {}
for ch in a:
    count[ch] = count.get(ch, 0) + 1
for ch in b:
    count[ch] = count.get(ch, 0) - 1
print("Yes" if all(v == 0 for v in count.values()) else "No")
```

Counting letters is O(n). Sorting both words also works but is O(n log n).

:::example Leap year
Print `Yes` if the year is a leap year, else `No`.

Input: `2024` → `Yes`; `1900` → `No`; `2000` → `Yes`
:::

```python
y = int(input())
leap = (y % 4 == 0 and y % 100 != 0) or y % 400 == 0
print("Yes" if leap else "No")
```

Divisible by 4 but not by 100, or divisible by 400. 1900 and 2000 are the classic hidden test cases.

:::example Move zeros to the end
Move all zeros to the end, keeping the order of the other numbers.

Input: `0 1 0 3 12` → Output: `1 3 12 0 0`
:::

```python
a = list(map(int, input().split()))
non_zero = [x for x in a if x != 0]
print(*(non_zero + [0] * (len(a) - len(non_zero))))
```

Collect non-zero values in order, then add the right number of zeros. In C or Java, use a write pointer to do it in place.

:::example GCD and LCM
Print the GCD and the LCM of two positive numbers.

Input: `12 18` → Output: `6 36`
:::

```python
a, b = map(int, input().split())
x, y = a, b
while y:
    x, y = y, x % y
print(x, a * b // x)
```

Euclid's algorithm finds the GCD; then LCM = a × b / GCD.

:::example Most frequent element
Print the value that appears most often. If several tie, print the smallest.

Input: `1 3 3 2 2` → Output: `2` (2 and 3 both appear twice)
:::

```python
a = list(map(int, input().split()))
count = {}
for x in a:
    count[x] = count.get(x, 0) + 1
best = max(count.values())
print(min(x for x in count if count[x] == best))
```

Read the tie rule carefully. The smallest value, the first to appear and the largest give different answers here.

:::example Strong number
Print `Yes` if the sum of the factorials of the digits equals the number.

Input: `145` → `Yes` (1! + 4! + 5! = 145); `123` → `No`
:::

```python
n = int(input())
fact = [1] * 10
for i in range(1, 10):
    fact[i] = fact[i - 1] * i
print("Yes" if sum(fact[int(d)] for d in str(n)) == n else "No")
```

Pre-computing the factorials of 0 – 9 avoids recalculating them for every digit.

:::example Missing number
The numbers 1 to n are given with one missing. Print the missing number.

Input: `5`, `1 2 4 5` → Output: `3`
:::

```python
n = int(input())
a = list(map(int, input().split()))
print(n * (n + 1) // 2 - sum(a))
```

Expected sum n(n + 1)/2 minus the actual sum. In C or Java, use a long for large n to avoid overflow.

:::tip
After the sample tests pass, try your own edge cases with HackerRank's custom input: one element, all values equal, zero and very large values.
:::

:::practice leetcode focus=basics
Practise easy problems in Coding Practice.
:::
