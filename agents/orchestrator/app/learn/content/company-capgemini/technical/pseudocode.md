---
title: Capgemini pseudocode
summary: The pseudocode questions of the Capgemini technical test: the operators and C-style rules they test, a tracing method, and 26 practice questions with answers checked by running them.
takeaways:
- Pseudocode is reported as one of the most important parts of the Capgemini technical test
- The questions follow C rules: integer division, mod, bitwise operators, recursion and true = 1
- Trace with a variable table; most wrong answers come from skipping a step
---
## What to expect

Capgemini's technical test is commonly reported to include a large **pseudocode** section: about **25 – 30 questions**, though the count varies by drive. Each question shows a short program in a C-like style and asks for its output. Many candidates find it the hardest part of the test, so it deserves daily practice.

Every answer below was checked by translating the pseudocode into Python and running it.

## Rules the questions follow

| Rule | Example |
| --- | --- |
| `/` between integers drops the fraction | 7 / 2 = 3, 100 / 8 = 12 |
| `mod` (or `%`) gives the remainder | 17 mod 5 = 2 |
| Normal precedence: `*`, `/` and `mod` before `+` and `-` | 2 + 3 * 4 − 6 / 2 = 11 |
| A comparison gives 1 (true) or 0 (false) | (5 > 3) + (5 == 5) = 2 |
| `&` AND, `|` OR, `^` XOR work on bits | 12 & 10 = 8, `12 | 10` = 14, 12 ^ 10 = 6 |
| `x << k` multiplies by 2ᵏ; `x >> k` divides by 2ᵏ | 5 << 2 = 20, 20 >> 1 = 10 |
| `n & (n − 1)` removes the lowest 1-bit | 12 & 11 = 8 |
| `&&` and `||` are logical AND and OR | both true / at least one true |

:::remember
Write the binary form of small numbers before doing bitwise questions: 5 = 0101, 6 = 0110, 10 = 1010, 11 = 1011, 12 = 1100, 13 = 1101, 29 = 11101.
:::

:::tip
Make a table with one column per variable and update it after every line. For loops, add one row per iteration. For recursion, write each call on its own line and return values upwards.
:::

## Variables, operators and conditions

:::example Q1. Swapping without a third variable
```text
Integer a = 5, b = 3
a = a + b
b = a - b
a = a - b
Print a, b
```

**Answer: 3 5.** a becomes 8; b = 8 − 3 = 5; a = 8 − 5 = 3. The values are swapped.
:::

:::example Q2. Bitwise operators
```text
Integer a = 12, b = 10
Print (a & b), (a | b), (a ^ b)
```

**Answer: 8 14 6.** 1100 & 1010 = 1000; 1100 OR 1010 = 1110; 1100 XOR 1010 = 0110.
:::

:::example Q3. Shifts
```text
Integer x = 5
x = x << 2
x = x >> 1
Print x
```

**Answer: 10.** 5 × 4 = 20, then 20 / 2 = 10.
:::

:::example Q4. Integer division and mod
```text
Integer x = 10, y = 3
x = x mod y + x / y
Print x
```

**Answer: 4.** 10 mod 3 = 1 and 10 / 3 = 3.
:::

:::example Q5. Precedence
```text
Integer a
a = 2 + 3 * 4 - 6 / 2
Print a
```

**Answer: 11.** 3 × 4 = 12 and 6 / 2 = 3 first, then 2 + 12 − 3.
:::

:::example Q6. Comparisons as numbers
```text
Integer a = 5
Print (a > 3) + (a < 3) + (a == 5)
```

**Answer: 2.** The comparisons give 1, 0 and 1.
:::

:::example Q7. Nested conditions
```text
Integer a = 7, b = 9, c = 4
if (a > b && a > c)
    Print a
else if (b > c)
    Print b
else
    Print c
end if
```

**Answer: 9.** a > b is false, so the first branch fails; b > c is true.
:::

:::example Q8. XOR swap
```text
Integer a = 6, b = 11
a = a ^ b
b = a ^ b
a = a ^ b
Print a, b
```

**Answer: 11 6.** Three XORs swap two values without a third variable.
:::

:::example Q9. Reassignment
```text
Integer a = 3, b
b = a * 2
a = b - a
b = a + b
Print a, b
```

**Answer: 3 9.** b = 6; a = 6 − 3 = 3; b = 3 + 6 = 9.
:::

## Loops

:::example Q10. Sum of multiples
```text
Integer i, s = 0
for (i = 1 to 10)
    if (i mod 3 == 0)
        s = s + i
    end if
end for
Print s
```

**Answer: 18.** 3 + 6 + 9.
:::

:::example Q11. Digit sum
```text
Integer n = 4096, c = 0
while (n > 0)
    c = c + (n mod 10)
    n = n / 10
end while
Print c
```

**Answer: 19.** 6 + 9 + 0 + 4.
:::

:::example Q12. Nested loop count
```text
Integer i, j, c = 0
for (i = 1 to 4)
    for (j = i to 4)
        c = c + 1
    end for
end for
Print c
```

**Answer: 10.** The inner loop runs 4, 3, 2 and 1 times.
:::

:::example Q13. Array with a step
```text
Integer arr[5] = {2, 4, 6, 8, 10}
Integer i, s = 0
for (i = 0 to 4 step 2)
    s = s + arr[i]
end for
Print s
```

**Answer: 18.** Indexes 0, 2 and 4: 2 + 6 + 10.
:::

:::example Q14. Loop with break
```text
Integer i, s = 0
for (i = 1 to 100)
    s = s + i
    if (s > 20)
        break
    end if
end for
Print i, s
```

**Answer: 6 21.** s goes 1, 3, 6, 10, 15, 21; the loop stops when i = 6.
:::

:::example Q15. Loop with continue
```text
Integer i, x = 0
for (i = 1 to 5)
    if (i mod 2 == 0)
        continue
    end if
    x = x + i * i
end for
Print x
```

**Answer: 35.** Only odd i are used: 1 + 9 + 25.
:::

:::example Q16. Counting set bits
```text
Integer n = 29, c = 0
while (n != 0)
    n = n & (n - 1)
    c = c + 1
end while
Print c
```

**Answer: 4.** 29 = 11101 has four 1-bits, and each step removes one.
:::

:::example Q17. Fibonacci loop
```text
Integer a = 0, b = 1, c, i
for (i = 1 to 6)
    c = a + b
    a = b
    b = c
end for
Print b
```

**Answer: 13.** b takes the values 1, 2, 3, 5, 8, 13.
:::

:::example Q18. Palindrome check
```text
Integer n = 1221, t = n, rev = 0
while (t > 0)
    rev = rev * 10 + t mod 10
    t = t / 10
end while
if (rev == n)
    Print "Yes"
else
    Print "No"
end if
```

**Answer: Yes.** The reversed number is 1221.
:::

:::example Q19. Halving
```text
Integer n = 100, c = 0
while (n > 1)
    n = n / 2
    c = c + 1
end while
Print c
```

**Answer: 6.** 100 → 50 → 25 → 12 → 6 → 3 → 1.
:::

:::example Q20. Diagonals of a matrix
```text
Integer m[3][3] = {{1, 2, 3}, {4, 5, 6}, {7, 8, 9}}
Integer i, s = 0
for (i = 0 to 2)
    s = s + m[i][i] + m[i][2 - i]
end for
s = s - m[1][1]
Print s
```

**Answer: 25.** Main diagonal 1 + 5 + 9 = 15, other diagonal 3 + 5 + 7 = 15, and the centre 5 was counted twice: 30 − 5.
:::

## Recursion

:::example Q21. Skipping factorial
```text
Integer fun(Integer n)
    if (n <= 1)
        return 1
    end if
    return n * fun(n - 2)
end function
Print fun(7)
```

**Answer: 105.** 7 × 5 × 3 × 1.
:::

:::example Q22. Counting 1-bits recursively
```text
Integer fun(Integer n)
    if (n == 0)
        return 0
    end if
    return fun(n / 2) + n mod 2
end function
Print fun(13)
```

**Answer: 3.** 13 = 1101 in binary; the function adds up the bits.
:::

:::example Q23. GCD
```text
Integer fun(Integer a, Integer b)
    if (b == 0)
        return a
    end if
    return fun(b, a mod b)
end function
Print fun(84, 36)
```

**Answer: 12.** (84, 36) → (36, 12) → (12, 0).
:::

:::example Q24. Fast power
```text
Integer fun(Integer x, Integer y)
    if (y == 0)
        return 1
    end if
    if (y mod 2 == 0)
        return fun(x, y / 2) * fun(x, y / 2)
    end if
    return x * fun(x, y - 1)
end function
Print fun(3, 5)
```

**Answer: 243.** The function computes x to the power y: 3⁵.
:::

:::example Q25. Print order in recursion
```text
fun(Integer n)
    if (n > 0)
        fun(n - 1)
        Print n
    end if
end function
fun(3)
```

**Answer: 1 2 3.** Each call prints **after** its smaller call returns. If `Print n` came before `fun(n - 1)`, the output would be 3 2 1.
:::

:::example Q26. Counting digits recursively
```text
Integer fun(Integer n)
    if (n < 10)
        return 0
    end if
    return 1 + fun(n / 10)
end function
Print fun(98765)
```

**Answer: 4.** The function returns the number of digits minus one: 98765 has 5 digits.
:::

:::trick
For recursion, first find what the function **does** (powers, GCD, digit count) using a tiny input such as fun(2). Then you can often answer the real input without tracing every call.
:::

:::practice aptitude sets=pseudocode
Practise more output questions in the Aptitude Trainer.
:::
