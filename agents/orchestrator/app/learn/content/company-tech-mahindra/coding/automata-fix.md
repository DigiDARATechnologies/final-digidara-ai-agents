---
title: Tech Mahindra Automata Fix (debugging)
summary: How the Automata Fix section works, the bugs it usually hides, and eight practice programs where you find and fix the bug, with tested answers.
takeaways:
- Automata Fix gives you working-looking code with a bug; you change a few lines to make it correct
- Most bugs are in loop limits, initial values, conditions or return values
- Read the code, run the sample in your head, and find where it goes wrong
---
## What Automata Fix is

In the Tech Mahindra technical round, the coding part is reported to include **Automata Fix** questions. You get a short program that **compiles but gives wrong output** (or a small error), and you must fix it, usually by changing **one to three lines**. The languages are typically C, C++ and Java; the logic is the same in Python, which we use here so you can practise the thinking.

## The bugs that appear most

| Bug type | Example |
| --- | --- |
| Loop limit off by one | `range(1, n)` instead of `range(1, n + 1)`; `<` instead of `<=` |
| Wrong starting value | Maximum starts at 0, so all-negative arrays fail |
| Variable reset inside the loop | `count = 0` inside the loop instead of before it |
| Wrong variable in a condition | Checking the index `i` instead of the value `a[i]` |
| Wrong operator | `=` in place of `+=`, `>` in place of `<` |
| Wrong return value | Returning `b` instead of `a` at the base case |
| Input destroyed | Changing `n` in a loop and then comparing with `n` |

## A method that works

1. **Read the task**, not just the code. Know what the right output is.
2. **Run the sample input in your head** with a small table of variable values.
3. Where your table and the expected output disagree, you have found the bug.
4. **Change as little as possible.** Rewriting the whole program wastes time and may break other test cases.

The programs below are written in the Tech Mahindra style for practice. For each one, the buggy code was run to confirm it fails, and the fixed code was run to confirm it passes.

:::example Fix 1: Sum of even numbers
The program should print the sum of the even numbers in the array.

Input: `5`, `1 2 3 4 6` → Expected: `12`
:::

The given code:

```python
n = int(input())
a = list(map(int, input().split()))
total = 0
for i in range(n):
    if i % 2 == 0:
        total += a[i]
print(total)
```

:::example Answer
**The bug:** it checks whether the **index** `i` is even, not the **value** `a[i]`. It prints 10 (1 + 3 + 6) instead of 12.

```python
n = int(input())
a = list(map(int, input().split()))
total = 0
for i in range(n):
    if a[i] % 2 == 0:
        total += a[i]
print(total)
```

Check what each condition is really testing: positions and values are a very common mix-up.
:::

:::example Fix 2: Factorial
The program should print n!.

Input: `5` → Expected: `120`
:::

The given code:

```python
n = int(input())
fact = 1
for i in range(1, n):
    fact *= i
print(fact)
```

:::example Answer
**The bug:** `range(1, n)` stops at n − 1, so it prints 24.

```python
n = int(input())
fact = 1
for i in range(1, n + 1):
    fact *= i
print(fact)
```

`range(a, b)` never includes b. In C or Java, the same bug is `i < n` instead of `i <= n`.
:::

:::example Fix 3: Count a character
The program should count how many times the character c appears in s.

Input: `banana` and `a` → Expected: `3`
:::

The given code:

```python
s = input()
c = input()
for ch in s:
    count = 0
    if ch == c:
        count += 1
print(count)
```

:::example Answer
**The bug:** `count = 0` is **inside** the loop, so the count restarts for every character. It prints 1.

```python
s = input()
c = input()
count = 0
for ch in s:
    if ch == c:
        count += 1
print(count)
```

Counters and totals must be set **before** the loop.
:::

:::example Fix 4: Largest element
The program should print the largest element.

Input: `3`, `-5 -2 -9` → Expected: `-2`
:::

The given code:

```python
n = int(input())
a = list(map(int, input().split()))
largest = 0
for x in a:
    if x > largest:
        largest = x
print(largest)
```

:::example Answer
**The bug:** `largest` starts at 0, which is bigger than every negative number, so it prints 0.

```python
n = int(input())
a = list(map(int, input().split()))
largest = a[0]
for x in a:
    if x > largest:
        largest = x
print(largest)
```

Start a maximum or minimum with the **first element**, never with 0.
:::

:::example Fix 5: Reverse an array
The program should reverse the array in place.

Input: `5`, `1 2 3 4 5` → Expected: `5 4 3 2 1`
:::

The given code:

```python
n = int(input())
a = list(map(int, input().split()))
for i in range(n):
    a[i], a[n - 1 - i] = a[n - 1 - i], a[i]
print(*a)
```

:::example Answer
**The bug:** the loop runs over the **whole** array, so every pair is swapped twice and the array comes back unchanged.

```python
n = int(input())
a = list(map(int, input().split()))
for i in range(n // 2):
    a[i], a[n - 1 - i] = a[n - 1 - i], a[i]
print(*a)
```

When swapping from both ends, stop at the middle: `n // 2` swaps.
:::

:::example Fix 6: Is the array sorted?
The program should print `Yes` if the array is in non-decreasing order, otherwise `No`.

Input: `4`, `1 3 2 4` → Expected: `No`
:::

The given code:

```python
n = int(input())
a = list(map(int, input().split()))
result = "No"
for i in range(n - 1):
    if a[i] <= a[i + 1]:
        result = "Yes"
        break
print(result)
```

:::example Answer
**The bug:** it says `Yes` as soon as **one** pair is in order. It must say `No` as soon as one pair is **out** of order.

```python
n = int(input())
a = list(map(int, input().split()))
result = "Yes"
for i in range(n - 1):
    if a[i] > a[i + 1]:
        result = "No"
        break
print(result)
```

To check "all pairs are fine", assume `Yes` and look for one counter-example.
:::

:::example Fix 7: GCD
The program should print the greatest common divisor of two numbers.

Input: `36 48` → Expected: `12`
:::

The given code:

```python
def gcd(a, b):
    if b == 0:
        return b
    return gcd(b, a % b)

x, y = map(int, input().split())
print(gcd(x, y))
```

:::example Answer
**The bug:** the base case returns `b`, which is always 0 there. It must return `a`.

```python
def gcd(a, b):
    if b == 0:
        return a
    return gcd(b, a % b)

x, y = map(int, input().split())
print(gcd(x, y))
```

Check base cases carefully; they decide the final answer of a recursive function.
:::

:::example Fix 8: Palindrome number
The program should print `Yes` if n reads the same backwards.

Input: `121` → Expected: `Yes`
:::

The given code:

```python
n = int(input())
rev = 0
while n > 0:
    rev = rev * 10 + n % 10
    n //= 10
print("Yes" if rev == n else "No")
```

:::example Answer
**The bug:** the loop reduces `n` to 0, and then `rev` is compared with 0. It always prints `No`.

```python
n = int(input())
original = n
rev = 0
while n > 0:
    rev = rev * 10 + n % 10
    n //= 10
print("Yes" if rev == original else "No")
```

Save the original value before a loop changes it.
:::

:::tip
In Automata Fix, if the code fails only for some inputs, test an edge case in your head: n = 0, n = 1, all negative numbers, or an empty string. The bug often shows up there.
:::

:::practice leetcode focus=debugging
Practise reading and writing code in Coding Practice.
:::
