---
title: Accenture pseudocode
summary: How to read and trace the pseudocode questions in the Accenture technical test, with the operators that cause mistakes and fifteen practice questions with answers.
takeaways:
- About 15 – 20 pseudocode questions; one of the largest technical sections
- Trace with a variable table: one row per line or loop iteration
- Watch for integer division, mod, bitwise operators and recursion
---
## What to expect

Accenture's technical test is reported to include **about 15 – 20 pseudocode questions**. You read a short program in a language-neutral style and choose its output. Every answer below was checked by translating the pseudocode into Python and running it.

## Operators to know

| Operator | Meaning | Example |
| --- | --- | --- |
| `mod` | Remainder | 17 mod 5 = 2 |
| `/` on integers | Whole-number division | 7 / 2 = 3 |
| `&` | Bitwise AND | 5 & 3 = 1 (101 & 011 = 001) |
| `|` | Bitwise OR | `5 | 3` = 7 (101 OR 011 = 111) |
| `^` | Bitwise XOR | 5 ^ 3 = 6 (101 ^ 011 = 110) |
| `<<` / `>>` | Shift left / right | 7 << 1 = 14, 14 >> 2 = 3 |
| `&&` / `||` | Logical AND / OR | True only if both / if either |

:::tip
Make a table with one column per variable. Update it after every line, and add a new row for each loop iteration. It feels slow, but it is the fastest way to be right.
:::

## Practice questions

:::example Q1. If-else
```text
Integer a, b, c
Set a = 5, b = 3
c = a + b
if (c > 7)
    a = a * 2
else
    a = a - 2
end if
Print a + c
```

**Answer: 18.** c = 8, which is greater than 7, so a = 10. 10 + 8 = 18.
:::

:::example Q2. While loop with mod
```text
Integer x = 10, y = 0
while (x > 0)
    y = y + (x mod 3)
    x = x - 2
end while
Print y
```

**Answer: 6.** x takes the values 10, 8, 6, 4, 2, with remainders 1, 2, 0, 1, 2. 1 + 2 + 0 + 1 + 2 = 6.
:::

:::example Q3. XOR swap
```text
Integer a = 12, b = 10
a = a ^ b
b = a ^ b
a = a ^ b
Print a, b
```

**Answer: 10 12.** Three XORs swap two numbers without a third variable.
:::

:::example Q4. Bitwise AND and OR
```text
Integer p = 5, q = 3
Print (p & q) + (p | q)
```

**Answer: 8.** 5 & 3 = 1 and 5 | 3 = 7.
:::

:::example Q5. Recursion stepping by two
```text
Function fun(Integer n)
    if (n <= 0)
        return 0
    return n + fun(n - 2)
End Function
Print fun(7)
```

**Answer: 16.** 7 + 5 + 3 + 1 + 0.
:::

:::example Q6. Recursive power
```text
Function fun(Integer a, Integer b)
    if (b == 0)
        return 1
    return a * fun(a, b - 1)
End Function
Print fun(3, 4)
```

**Answer: 81.** It computes 3⁴.
:::

:::example Q7. Array with a condition
```text
Integer arr[5] = {3, 1, 4, 1, 5}
Integer s = 0
for (i = 0 to 4)
    if (arr[i] mod 2 == 1)
        s = s + arr[i]
    end if
end for
Print s
```

**Answer: 10.** The odd values are 3, 1, 1 and 5.
:::

:::example Q8. Nested loops
```text
Integer count = 0
for (i = 1 to 3)
    for (j = 1 to i)
        count = count + 1
    end for
end for
Print count
```

**Answer: 6.** The inner loop runs 1, 2 and 3 times.
:::

:::example Q9. Reversing digits
```text
Integer n = 1234, r = 0
while (n != 0)
    r = r * 10 + (n mod 10)
    n = n / 10
end while
Print r
```

**Answer: 4321.** Integer division drops the last digit each time.
:::

:::example Q10. Shifts
```text
Integer a = 7
a = a << 1
a = a >> 2
Print a
```

**Answer: 3.** 7 << 1 = 14; 14 >> 2 = 3 (14 / 4, dropping the fraction).
:::

:::example Q11. Logical operators
```text
Integer x = 5, y = 7
if (x > 3 && y < 5)
    Print "A"
else if (x > 3 || y < 5)
    Print "B"
else
    Print "C"
end if
```

**Answer: B.** The first condition needs both parts; y < 5 is false. The second needs only one; x > 3 is true.
:::

:::example Q12. Do-while
```text
Integer i = 0, s = 0
do
    s = s + i
    i = i + 3
while (i < 10)
Print s
```

**Answer: 18.** s adds 0, 3, 6 and 9; then i becomes 12 and the loop stops.
:::

:::example Q13. Counting steps
```text
Function steps(Integer n)
    if (n == 1)
        return 0
    if (n mod 2 == 0)
        return 1 + steps(n / 2)
    return 1 + steps(3 * n + 1)
End Function
Print steps(6)
```

**Answer: 8.** 6 → 3 → 10 → 5 → 16 → 8 → 4 → 2 → 1 is 8 steps.
:::

:::example Q14. Mod and integer division
```text
Integer a = 10, b = 4
Print (a mod b) + (a / b)
```

**Answer: 4.** 10 mod 4 = 2 and 10 / 4 = 2 in integer division.
:::

:::example Q15. Doubling loop
```text
Integer c = 0
for (i = 1; i <= 100; i = i * 2)
    c = c + 1
end for
Print c
```

**Answer: 7.** i takes the values 1, 2, 4, 8, 16, 32 and 64; the next value, 128, stops the loop.
:::

:::warning
A loop that doubles or halves its counter runs about log₂(n) times, not n times. This is a favourite trap.
:::

:::practice aptitude sets=pseudocode
Practise more code-tracing questions in the Aptitude Trainer.
:::
