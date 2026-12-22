---
title: Number systems and conversions
agent_category: Computer Fundamentals
agent_topic:
- Number Systems & Conversions
summary: Binary, octal, decimal and hexadecimal, conversions between them, and binary addition and 2's complement for negative numbers.
takeaways:
- Decimal to base b: divide by b repeatedly and read remainders bottom-up
- Binary ↔ octal: groups of 3 bits; binary ↔ hex: groups of 4 bits
- 2's complement of a number = invert all bits, then add 1
---
## The four systems

| System | Base | Digits |
| --- | --- | --- |
| Binary | 2 | 0, 1 |
| Octal | 8 | 0–7 |
| Decimal | 10 | 0–9 |
| Hexadecimal | 16 | 0–9, A=10 … F=15 |

## Decimal → binary

:::example 45 to binary
45 ÷ 2 = 22 r 1; 22 ÷ 2 = 11 r 0; 11 ÷ 2 = 5 r 1; 5 ÷ 2 = 2 r 1; 2 ÷ 2 = 1 r 0; 1 ÷ 2 = 0 r 1.

**Solution.** Read remainders bottom-up: **101101**.
:::

## Binary → decimal

:::example 101101 to decimal
**Solution.** 32 + 0 + 8 + 4 + 0 + 1 = **45**.
:::

## Binary ↔ octal and hex

:::example 101101 to octal and hex
**Solution.**
- Octal (groups of 3 from the right): 101 101 → **55₈**
- Hex (groups of 4): 0010 1101 → **2D₁₆**
:::

:::example Hex to decimal
2F₁₆ = 2 × 16 + 15 = **47**.
:::

## Binary arithmetic

| A | B | Sum | Carry |
| --- | --- | --- | --- |
| 0 | 0 | 0 | 0 |
| 0 | 1 | 1 | 0 |
| 1 | 0 | 1 | 0 |
| 1 | 1 | 0 | 1 |

:::example Add 1011 + 0110
**Solution.** 11 + 6 = 17 = **10001**.
:::

## Negative numbers: 2's complement

:::example −5 in 8 bits
5 = 00000101. Invert → 11111010. Add 1 → **11111011**.
:::

:::remember
With n bits, 2's complement stores −2ⁿ⁻¹ to 2ⁿ⁻¹ − 1. For 8 bits: −128 to 127.
:::

## Practice

**Q1.** Convert 25 to binary. **Answer: 11001.**

**Q2.** Convert 11110000 to hex. **Answer: F0.**

**Q3.** What is 777₈ in decimal? **Answer: 511.**

**Q4.** Range of an 8-bit unsigned number? **Answer: 0 to 255.**

:::practice aptitude
Practise number systems in the Aptitude Trainer.
:::
