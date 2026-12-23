---
title: Flowcharts, pseudocode, code tracing and output prediction
agent_category: Technical Aptitude
agent_topic:
- Flowcharts
- Pseudocode
- Code Tracing
- Output Prediction
- Basic Algorithms
summary: Read flowchart symbols and pseudocode, trace variables step by step with a table, and predict outputs of basic algorithms such as swaps, sums, GCD and digit operations.
takeaways:
- Trace with a table: one column per variable, one row per step
- Watch loop bounds, integer division and when values update
- Recognise common algorithms by shape: digit loops, GCD, prime checks, swaps
---
## Flowchart symbols

| Symbol | Meaning |
| --- | --- |
| Oval | start or end |
| Parallelogram | input or output |
| Rectangle | process (calculation, assignment) |
| Diamond | decision (yes/no) |
| Arrow | flow of control |

## Pseudocode

Pseudocode is plain-language code without strict syntax.

```text
SET sum = 0
FOR i = 1 TO 5
    IF i MOD 2 = 1 THEN
        sum = sum + i
    END IF
END FOR
PRINT sum
```

**Output:** 1 + 3 + 5 = **9**.

## Code tracing with a table

:::example Trace
```text
a = 2, b = 5
WHILE b > 0
    a = a + b
    b = b - 2
END WHILE
PRINT a
```

| Step | a | b |
| --- | --- | --- |
| start | 2 | 5 |
| 1 | 7 | 3 |
| 2 | 10 | 1 |
| 3 | 11 | −1 |

**Output: 11.**
:::

## Basic algorithms to recognise

:::example GCD (Euclid)
```text
FUNCTION gcd(a, b)
    WHILE b ≠ 0
        t = b
        b = a MOD b
        a = t
    RETURN a
```
gcd(48, 18): (48, 18) → (18, 12) → (12, 6) → (6, 0) → **6**.
:::

:::example Reverse a number
```text
n = 1230, r = 0
WHILE n > 0
    r = r * 10 + n MOD 10
    n = n DIV 10
PRINT r
```
**Output: 321** (the trailing zero disappears).
:::

:::example Swap without a temporary
```text
a = 5, b = 9
a = a + b    // 14
b = a - b    // 5
a = a - b    // 9
```
**Result:** a = 9, b = 5.
:::

## Output prediction tips

- Check whether `print` is **inside or outside** the loop.
- Know the language's **integer division** and **string repetition** rules ("ab" * 3 = "ababab" in Python).
- Remember **post-increment**: in C, `x = 5; y = x++;` gives y = 5, x = 6.

## Practice

**Q1.** Output: `x = 1; FOR i = 1 TO 4: x = x * i; PRINT x`. **Answer: 24.**

**Q2.** In C: `int x = 3; int y = ++x + x++;` — why should you avoid this in interviews and real code? **Answer: it is undefined behaviour in C (x is modified twice without a sequence point), so the result is not reliable.**

**Q3.** gcd(81, 27)? **Answer: 27.**

:::practice leetcode
Practise output prediction with the coding agent.
:::
