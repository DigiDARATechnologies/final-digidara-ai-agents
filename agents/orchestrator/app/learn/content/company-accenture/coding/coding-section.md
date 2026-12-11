---
title: Accenture coding round
summary: How the Accenture coding round works, the "complete the function" format, and eight problems in the Accenture style with tested solutions.
takeaways:
- About 2 problems in about 45 minutes; fully solving at least one is commonly reported as needed
- Problems often give a function to complete and ask you to return the answer
- Handle edge cases such as empty input and return the exact value asked for
---
## How the coding round works

- About **2 problems in about 45 minutes** (as reported). The level is easy to medium.
- You usually **complete a given function** (for example `int differenceOfSum(int n, int m)`) instead of writing the whole program. The platform reads the input and calls your function.
- Your function is checked against **hidden test cases**. Candidates commonly report that you need **at least one problem fully correct** to move on; two clears it comfortably.
- Languages offered usually include C, C++, Java and Python.

## The function format

In the test, you fill in only the function body. Here is the shape in Java and C++; our Python solutions below include the input-reading lines so you can run them yourself.

```java
public class Solution {
    public static int differenceOfSum(int n, int m) {
        // write your code here and return the answer
        return 0;
    }
}
```

```cpp
int differenceOfSum(int n, int m) {
    // write your code here and return the answer
    return 0;
}
```

:::warning
If the function must **return** a value, do not print it, and do not print extra text. Read the problem for what to return when there is no answer (often 0 or -1).
:::

The problems below are written in the Accenture style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Difference of sums
Return (sum of numbers from 1 to n not divisible by m) − (sum of numbers from 1 to n divisible by m).

Input: `10 3` → Output: `19` (37 − 18)
:::

```python
def difference_of_sum(n, m):
    divisible = sum(i for i in range(1, n + 1) if i % m == 0)
    return sum(range(1, n + 1)) - 2 * divisible

n, m = map(int, input().split())
print(difference_of_sum(n, m))
```

Total − 2 × divisible gives the same result as two separate sums, with one less loop.

:::example Count above average
Return how many elements are strictly greater than the average.

Input: `5`, `1 2 3 4 10` → Output: `1` (average 4)
:::

```python
def count_above_average(a):
    avg = sum(a) / len(a)
    return sum(1 for x in a if x > avg)

n = int(input())
a = list(map(int, input().split()))
print(count_above_average(a))
```

Use true division for the average; integer division would give the wrong answer for some inputs.

:::example Product of the smallest pair
Return the product of the two smallest elements if their sum is at most `total`; return 0 if their sum is larger, and -1 if there are fewer than 2 elements.

Input: total `9`, `5`, `5 2 4 3 9` → Output: `6` (2 × 3, and 2 + 3 ≤ 9)
:::

```python
def product_small_pair(total, a):
    if len(a) < 2:
        return -1
    x, y = sorted(a)[:2]
    return x * y if x + y <= total else 0

total = int(input())
n = int(input())
a = list(map(int, input().split()))
print(product_small_pair(total, a))
```

Check the "fewer than 2 elements" case first; it is a classic hidden test case.

:::example Password check
Return 1 if the password is valid, else 0. Valid means: at least 4 characters, at least one digit, at least one capital letter, no space or `/`, and the first character is not a digit.

Input: `aA1_67` → `1`; `1Abc` → `0`; `aB1` → `0`
:::

```python
def check_password(p):
    if len(p) < 4 or p[0].isdigit():
        return 0
    if " " in p or "/" in p:
        return 0
    has_digit = any(ch.isdigit() for ch in p)
    has_upper = any(ch.isupper() for ch in p)
    return 1 if has_digit and has_upper else 0

p = input()
print(check_password(p))
```

Check each rule separately and return 0 as soon as one fails. Listing the rules first prevents missing one.

:::example Count carries
Return the number of carries when adding two numbers digit by digit.

Input: `451 349` → Output: `2`; `999 1` → `3`
:::

```python
def count_carries(a, b):
    carry = count = 0
    while a > 0 or b > 0:
        s = a % 10 + b % 10 + carry
        carry = 1 if s >= 10 else 0
        count += carry
        a //= 10
        b //= 10
    return count

a, b = map(int, input().split())
print(count_carries(a, b))
```

Keep going while either number has digits left, so different lengths (like 999 + 1) work.

:::example Swap two characters
Replace every c1 with c2 and every c2 with c1 in the string.

Input: `apples` and `a p` → Output: `paales`
:::

```python
def swap_chars(s, c1, c2):
    out = []
    for ch in s:
        if ch == c1:
            out.append(c2)
        elif ch == c2:
            out.append(c1)
        else:
            out.append(ch)
    return "".join(out)

s = input()
c1, c2 = input().split()
print(swap_chars(s, c1, c2))
```

Doing two separate `replace` calls would turn everything into one letter. Build the result in one pass instead.

:::example Evaluate a binary string
A string has bits separated by operators: A = AND, B = OR, C = XOR. Evaluate from left to right (no precedence).

Input: `1C0C1C1A0B1` → Output: `1`
:::

```python
def evaluate(s):
    result = int(s[0])
    for i in range(1, len(s), 2):
        op, bit = s[i], int(s[i + 1])
        if op == "A":
            result &= bit
        elif op == "B":
            result |= bit
        else:
            result ^= bit
    return result

print(evaluate(input().strip()))
```

Bits are at even positions and operators at odd positions. Start with the first bit and apply each operator in order.

:::example Feeding rats
Each of r rats needs `unit` food. Houses are visited in order; return the minimum number of houses needed to collect enough food, or 0 if all houses together are not enough.

Input: `7 2`, `2 8 3 5 7 4 1 2` → Output: `4` (2 + 8 + 3 + 5 = 18 ≥ 14)
:::

```python
def min_houses(rats, unit, food):
    need = rats * unit
    total = 0
    for i, f in enumerate(food):
        total += f
        if total >= need:
            return i + 1
    return 0

rats, unit = map(int, input().split())
food = list(map(int, input().split()))
print(min_houses(rats, unit, food))
```

Stop as soon as the running total reaches the need. If the loop ends, the food was not enough.

:::tip
Read the function's return type and the "if no answer" rule before coding. Many Accenture test cases check exactly those edge cases.
:::

:::practice leetcode focus=basics
Practise easy problems in Coding Practice.
:::
