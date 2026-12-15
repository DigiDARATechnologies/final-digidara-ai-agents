---
title: Programming fundamentals, data types and operators
summary: Variables, data types, type conversion, and arithmetic, comparison, logical and bitwise operators with precedence — the basis of every output-prediction question.
agent_category: Technical Aptitude
agent_topic:
- Programming Fundamentals
- Variables & Data Types
- Operators & Expressions
takeaways:
- Integer division and modulo: 17 // 5 = 3, 17 % 5 = 2 (Python)
- Precedence: ** then * / // % then + − then comparisons then not, and, or
- Logical operators short-circuit: in 'a and b', b is not evaluated if a is false
---
## Variables and data types

| Type | Python | C / Java | Example |
| --- | --- | --- | --- |
| Integer | int | int, long | 42 |
| Real | float | float, double | 3.14 |
| Character | str of length 1 | char | 'A' |
| Text | str | String (Java), char[] (C) | "hello" |
| Boolean | bool | boolean (Java), int (C) | True |

- A **variable** is a named place in memory.
- **Static typing** (C, Java): type fixed at compile time. **Dynamic typing** (Python, JavaScript): type belongs to the value.
- **Type conversion**: implicit (int + float → float) or explicit (`int("5")`).

## Operators

| Group | Operators |
| --- | --- |
| Arithmetic | + − * / // % ** |
| Comparison | == != < > <= >= |
| Logical | and or not (C/Java: && ‖ !) |
| Bitwise | & (and), ^ (xor), ~ (not), << >> (shift); bitwise or is written as a vertical bar |
| Assignment | = += −= *= /= |

:::example Precedence
What is 2 + 3 * 4 ** 2 // 5 in Python?

**Solution.** 4 ** 2 = 16 → 3 * 16 = 48 → 48 // 5 = 9 → 2 + 9 = **11**.
:::

:::example Division across languages
7 / 2 in Python 3 is **3.5**; 7 // 2 is **3**. In C or Java, 7 / 2 with ints is **3**. And −7 // 2 in Python is **−4** (floor), while −7 / 2 in C is **−3** (truncation).
:::

:::example Bitwise
5 & 3 = ? 5 ^ 3 = ? 5 << 1 = ?

**Solution.** 101 & 011 = 001 → **1**. 101 ^ 011 = 110 → **6**. 5 << 1 = **10** (shifting left doubles).
:::

:::example Short-circuit
```python
x = 0
if x != 0 and 10 / x > 1:
    print("big")
print("done")
```
**Output:** `done` — the division never runs, because `x != 0` is false.
:::

## Practice

**Q1.** 17 % 5 + 17 // 5? **Answer: 5** (2 + 3).

**Q2.** Output of `print(10 > 5 and 3 > 4 or not False)`? **Answer: True.**

**Q3.** In C, what is 5 / 2 * 2.0? **Answer: 4.0** (5 / 2 = 2 with integer division, then 2 × 2.0).

**Q4.** 6 ^ 6 = ? **Answer: 0.**

:::practice leetcode
Practise coding problems with the coding agent.
:::
