---
title: Mock test (Capgemini)
summary: A full practice test in the Capgemini pattern: 8 pseudocode, 8 technical, 8 English and 6 game-style questions, plus 2 coding problems, with answers and tested solutions.
takeaways:
- Take the 30 questions in 35 minutes, then the coding part in 45 minutes
- Trace every pseudocode question with a variable table
- Review every mistake and redo it a week later
---
## How to take this test

| Part | Questions | Time |
| --- | --- | --- |
| A. Pseudocode | 8 | 12 min |
| B. Technical MCQs | 8 | 7 min |
| C. English | 8 | 8 min |
| D. Game-style questions | 6 | 8 min |
| E. Coding (Senior Analyst) | 2 | 45 min |

Write your answers on paper, then check them with the answer key. The questions are written in the Capgemini style for practice; every answer has been checked by running code or trying all possibilities.

## Part A: Pseudocode

**Q1.** What is printed?

```text
Integer a = 9, b = 4
Print a / b, a mod b, a & b
```

**Q2.** What is printed?

```text
Integer x = 3
x = x << 3
Print x | 5
```

**Q3.** What is printed?

```text
Integer i, s = 0
for (i = 10; i > 0; i = i - 3)
    s = s + i
end for
Print s
```

**Q4.** What is printed?

```text
Integer n = 345, p = 1
while (n > 0)
    p = p * (n mod 10)
    n = n / 10
end while
Print p
```

**Q5.** What is printed?

```text
Integer f(Integer n)
    if (n <= 2)
        return n
    end if
    return f(n - 1) + f(n - 2)
end function
Print f(6)
```

**Q6.** What is printed?

```text
Integer i, j, c = 0
for (i = 1 to 5)
    for (j = 1 to 5)
        if ((i + j) mod 4 == 0)
            c = c + 1
        end if
    end for
end for
Print c
```

**Q7.** What is printed?

```text
Integer a = 10, b = 20
if (a > b)
    a = b
else
    a = a + b
end if
Print a
```

**Q8.** What is printed?

```text
Integer h(Integer n)
    if (n == 0)
        return 0
    end if
    return n mod 10 + h(n / 10)
end function
Print h(h(9999))
```

## Part B: Technical MCQs

**Q9.** Which data structure works on the last-in, first-out principle?

**Q10.** What is the worst-case time complexity of binary search?

**Q11.** Which SQL command removes all rows but keeps the table structure?

**Q12.** Which OSI layer does TCP belong to?

**Q13.** Which OOP feature allows one method name with different parameter lists in the same class?

**Q14.** Which scheduling algorithm gives each process a fixed time slice in turn?

**Q15.** Which cloud service model provides virtual machines and storage?

**Q16.** In C, how many bytes does `char s[] = "Hello";` take?

## Part C: English

**Q17.** Find the error: "Each of the candidates (A) / were given (B) / a laptop (C) / for the test. (D)"

**Q18.** She has been working here ___ 2023. (for / since / from)

**Q19.** If he ___ harder, he would have passed. (studied / had studied / has studied)

**Q20.** Choose the synonym of **PRUDENT**: (a) careless (b) wise (c) proud (d) quick

**Q21.** Choose the antonym of **RIGID**: (a) firm (b) strict (c) flexible (d) hard

**Q22.** Choose the correctly spelt word: (a) occurence (b) occurrence (c) ocurrence (d) occurrance

**Q23.** Improve the bold part: "He **is knowing** the answer."

**Q24.** One word for "a list of items to be discussed at a meeting": (a) minutes (b) agenda (c) memo (d) notice

## Part D: Game-style questions

**Q25.** Digit challenge: fill with different digits from 1 to 9: □ × □ + □ = 15. Give one answer.

**Q26.** Switch challenge: apply the code 4123 to A B C D. (Each digit says which input position goes into that output position.)

**Q27.** Switch challenge: which code turns A B C D into C D A B?

**Q28.** Which number does not fit the pattern: 3, 6, 12, 24, 46, 96?

**Q29.** Which is the odd one out: circle, square, triangle, cube, pentagon?

**Q30.** A pattern repeats ▲ ● ■ ▲ ● ■ … What is the 20th symbol?

## Part E: Coding (45 minutes)

:::example Coding 1: Digital root
Add the digits of a number repeatedly until a single digit remains, and print it.

Input: `9875` → Output: `2` (9 + 8 + 7 + 5 = 29 → 2 + 9 = 11 → 1 + 1 = 2)
:::

:::example Coding 2: String compression
Replace each run of the same character with the character and the run length.

Input: `aaabbc` → Output: `a3b2c1`
:::

## Answer key

| Q | Answer | Explanation |
| --- | --- | --- |
| 1 | 2 1 0 | 9 / 4 = 2, 9 mod 4 = 1, 1001 AND 0100 = 0 |
| 2 | 29 | 3 × 8 = 24 = 11000; 11000 OR 00101 = 11101 |
| 3 | 22 | 10 + 7 + 4 + 1 |
| 4 | 60 | 5 × 4 × 3 |
| 5 | 13 | f(1..6) = 1, 2, 3, 5, 8, 13 |
| 6 | 6 | Sum 4: (1,3), (2,2), (3,1); sum 8: (3,5), (4,4), (5,3) |
| 7 | 30 | a > b is false, so a = 10 + 20 |
| 8 | 9 | h(9999) = 36, then h(36) = 9 |
| 9 | Stack | |
| 10 | O(log n) | The search range halves each step |
| 11 | TRUNCATE | DELETE without WHERE also removes all rows, but row by row |
| 12 | Transport (layer 4) | |
| 13 | Method overloading | Compile-time polymorphism |
| 14 | Round robin | |
| 15 | IaaS | |
| 16 | 6 | Five letters plus the ending null character |
| 17 | B | "Each" is singular: "was given" |
| 18 | since | A point in time |
| 19 | had studied | Third conditional |
| 20 | (b) wise | |
| 21 | (c) flexible | |
| 22 | (b) occurrence | Double c and double r |
| 23 | knows | "Know" is not normally used in continuous tenses |
| 24 | (b) agenda | Minutes are the record written after the meeting |
| 25 | For example 2 × 6 + 3 | Also 1 × 7 + 8, 2 × 4 + 7 and others (16 in all) |
| 26 | D A B C | 4th, 1st, 2nd, 3rd input |
| 27 | 3412 | |
| 28 | 46 | Each term doubles: 24 × 2 = 48 |
| 29 | Cube | The others are flat (2D) shapes |
| 30 | ● | The pattern repeats every 3; 20 leaves remainder 2 |

## Coding solutions

Both solutions have been tested on the sample and edge-case inputs.

```python
n = input().strip()
while len(n) > 1:
    n = str(sum(int(d) for d in n))
print(n)
```

Reading the number as a string makes it easy to add its digits. The loop stops when one digit is left; single-digit input such as `7` is printed unchanged.

```python
s = input().strip()
out = []
i = 0
while i < len(s):
    j = i
    while j < len(s) and s[j] == s[i]:
        j += 1
    out.append(f"{s[i]}{j - i}")
    i = j
print("".join(out))
```

The inner loop finds where each run ends; the run length is `j - i`. A single character becomes `a1`.

:::practice aptitude
Take more timed tests in the Aptitude Trainer.
:::

:::practice leetcode focus=basics
Practise more coding problems in Coding Practice.
:::
