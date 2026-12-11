---
title: Pseudocode in the Infosys test
summary: How to trace pseudocode quickly and correctly, with 18 Infosys-style questions on loops, conditions, recursion, bitwise operators, arrays and strings.
takeaways:
- Trace with a small table of variable values; never in your head
- Integer division drops the fraction: 7 / 2 = 3 when both are integers
- Know bitwise AND, OR, XOR and shifts, and how recursion unwinds
---
## How to read Infosys pseudocode

Pseudocode is code-like text that is not any one language. Infosys questions show a short program and ask for its output. The rules are usually like C:

| Symbol | Meaning |
| --- | --- |
| `a / b` with integers | integer division (fraction dropped): 17 / 4 = 4 |
| `a mod b` | remainder: 17 mod 4 = 1 |
| `&`, `|`, `^` | bitwise AND, OR, XOR |
| `<<`, `>>` | shift bits left (× 2 each step) or right (÷ 2 each step) |
| `and`, `or`, `not` | logical operators |

:::tip
Draw a table with one column per variable and one row per step of the loop. Most mistakes come from skipping a step.
:::

The questions below are written in the Infosys style for practice. Every output was checked by running the same logic as a real program.

## Basics and loops

:::example Swap without a third variable
```text
integer a = 5, b = 3
a = a + b
b = a - b
a = a - b
print a, b
```

**Output: 3 5.** a = 8, then b = 8 − 3 = 5, then a = 8 − 5 = 3. The values are swapped.
:::

:::example Sum of multiples
```text
integer s = 0
for i = 1 to 10
    if i mod 3 == 0
        s = s + i
print s
```

**Output: 18.** 3 + 6 + 9.
:::

:::example Nested loops
```text
integer c = 0
for i = 1 to 4
    for j = i to 4
        c = c + 1
print c
```

**Output: 10.** The inner loop runs 4, 3, 2, 1 times.
:::

:::example Reversing a number
```text
integer n = 1234, r = 0
while n > 0
    r = r * 10 + n mod 10
    n = n / 10
print r
```

**Output: 4321.**
:::

:::example Loop with break
```text
integer i = 1, s = 0
while true
    s = s + i
    if s > 20
        break
    i = i + 2
print i, s
```

**Output: 9 25.** s grows 1, 4, 9, 16, 25 as i takes 1, 3, 5, 7, 9; it stops when s = 25.
:::

:::example Skipping with continue
```text
integer t = 0
for i = 1 to 5
    if i mod 2 == 0
        continue
    t = t + i * i
print t
```

**Output: 35.** Only odd i: 1 + 9 + 25.
:::

:::example Doubling loop
```text
integer count = 0, k = 1
while k <= 100
    count = count + 1
    k = k * 2
print count, k
```

**Output: 7 128.** k takes 1, 2, 4, 8, 16, 32, 64 (7 times), then becomes 128.
:::

## Operators

:::example Bitwise operators
```text
integer a = 12, b = 10
print a & b, a | b, a ^ b
```

**Output: 8 14 6.** 12 = 1100, 10 = 1010. AND = 1000 (8), OR = 1110 (14), XOR = 0110 (6).
:::

:::example Shifts
```text
print 5 << 2, 20 >> 3
```

**Output: 20 2.** 5 × 2² = 20; 20 ÷ 2³ = 2 (fraction dropped).
:::

:::example Integer division and mod
```text
integer x = 17
x = x / 4 * 4 + x mod 4
print x
```

**Output: 17.** 17 / 4 = 4, × 4 = 16, plus 17 mod 4 = 1. This always gives back x.
:::

:::example Logical operators
```text
integer a = 5, b = 10, c = 0
if (a > 3 and b < 5) or c == 0
    print "Yes"
else
    print "No"
```

**Output: Yes.** (true and false) is false, but c == 0 is true, so the whole condition is true.
:::

:::example Increment order
```text
integer x = 5
integer y = x      // y takes 5
x = x + 1
x = x + 1
integer z = x
print y, z, x
```

**Output: 5 7 7.** This is how `y = x++` followed by `z = ++x` behaves: y gets the old value, z gets the value after the increase.
:::

## Recursion

:::example Skipping factorial
```text
function f(n)
    if n <= 1
        return 1
    return n * f(n - 2)
print f(7)
```

**Output: 105.** 7 × 5 × 3 × 1.
:::

:::example Fibonacci
```text
function g(n)
    if n <= 1
        return n
    return g(n - 1) + g(n - 2)
print g(7)
```

**Output: 13.** 0, 1, 1, 2, 3, 5, 8, 13.
:::

:::example Print order in recursion
```text
function p(n)
    if n == 0
        return
    p(n - 1)
    print n
p(3)
```

**Output: 1 2 3.** The calls go down to 0 first; the prints happen as the calls return.
:::

## Arrays and strings

:::example Above the average
```text
array A = [3, 8, 1, 9, 4]
integer avg = (3 + 8 + 1 + 9 + 4) / 5
integer c = 0
for each v in A
    if v > avg
        c = c + 1
print avg, c
```

**Output: 5 2.** Sum 25 / 5 = 5. Values above 5: 8 and 9.
:::

:::example Counting a letter
```text
string s = "INFOSYS"
integer c = 0
for each ch in s
    if ch == 'S'
        c = c + 1
print c
```

**Output: 2.**
:::

:::example GCD by subtraction
```text
integer a = 48, b = 18
while a != b
    if a > b
        a = a - b
    else
        b = b - a
print a
```

**Output: 6.** (48, 18) → (30, 18) → (12, 18) → (12, 6) → (6, 6).
:::

:::remember
Before answering, check: does the loop include its end value ("1 to 10" usually does)? Is the division integer? Does the condition use `>` or `>=`? These three details decide most pseudocode answers.
:::

:::practice leetcode focus=tracing
Build your tracing skill by solving small problems in Coding Practice.
:::
