---
title: Mock test (Tech Mahindra)
summary: A full practice test in the Tech Mahindra pattern: 32 aptitude and technical questions, an essay, an Automata Fix question and 2 coding problems, with answers and tested solutions.
takeaways:
- Answer in order and do not go back, as in the real test
- Write the essay in 20 minutes with a timer
- Review every mistake and redo it a week later
---
## How to take this test

| Part | Questions | Time |
| --- | --- | --- |
| A. Quantitative | 8 | 8 min |
| B. Logical | 8 | 8 min |
| C. English | 8 | 8 min |
| D. Essay | 1 (about 200 words) | 20 min |
| E. Technical MCQs | 8 | 8 min |
| F. Automata Fix | 1 | 10 min |
| G. Coding | 2 | 40 min |

Answer each question once and move on: the real test does not let you go back. The questions are written in the Tech Mahindra style for practice; every answer has been checked.

## Part A: Quantitative (8 minutes)

**Q1.** Find 25% of 480.

**Q2.** An item costs ₹400. At what price should it be sold for a 15% profit?

**Q3.** Two numbers are in the ratio 4 : 7 and their difference is 18. Find the larger number.

**Q4.** 12 men can finish a job in 15 days. How many days will 20 men take?

**Q5.** Convert 90 km/h into m/s.

**Q6.** Find the compound interest on ₹5,000 at 10% per year for 2 years.

**Q7.** In how many ways can 2 people be chosen from 10?

**Q8.** A letter is picked at random from the word TECH. What is the probability that it is a vowel?

## Part B: Logical (8 minutes)

**Q9.** 3, 7, 15, 31, ?

**Q10.** If CAT is coded as DBU, how is DOG coded?

**Q11.** B, D, G, K, ?

**Q12.** Find the odd one out: Circle, Square, Triangle, Cube.

**Q13.** In a class of 40, Rohan is 15th from the top. What is his rank from the bottom?

**Q14.** What is the angle between the clock hands at 6:30?

**Q15.** A is B's son. C is B's brother. How is C related to A?

**Q16.** Neha walks 3 km west, turns right and walks 4 km. How far is she from the start?

## Part C: English (8 minutes)

**Q17.** Choose the synonym of **rapid**: (a) slow (b) fast (c) steady

**Q18.** Choose the antonym of **humble**: (a) modest (b) arrogant (c) kind

**Q19.** Find the error: "She have finished her work."

**Q20.** He is interested ___ music. (on / in / at)

**Q21.** Change to passive: "The team will complete the project."

**Q22.** "Hit the books" means: (a) damage books (b) study hard (c) buy books

**Q23.** One word for "a person who cannot read or write": (a) illegal (b) illiterate (c) ignorant

**Q24.** Choose the correct spelling: (a) recieve (b) receive (c) receeve

## Part D: Essay (20 minutes)

Write about 200 words on:

**"Should students be allowed to use AI tools for their assignments?"**

Use the four-paragraph structure from the **English and essay** lesson, and keep 3 minutes to check your writing.

## Part E: Technical MCQs (8 minutes)

**Q25.** What does this C code print? `printf("%d", 10 % 4 * 3);`

**Q26.** What does this Python code print? `print(len("Tech Mahindra"))`

**Q27.** Which data structure follows FIFO? (a) stack (b) queue (c) tree

**Q28.** Which SQL clause sorts the result? (a) GROUP BY (b) ORDER BY (c) HAVING

**Q29.** How many bits are in a byte?

**Q30.** Which is **not** an object-oriented language? (a) Java (b) C++ (c) C

**Q31.** What does this Java code print? `System.out.println(5 / 2.0);`

**Q32.** What is the full form of DNS?

## Part F: Automata Fix (10 minutes)

The program should print the sum of the digits of n. For input `4321`, the expected output is `10`. Find and fix the bug.

```python
n = int(input())
s = 0
while n > 0:
    s = n % 10
    n //= 10
print(s)
```

## Part G: Coding (40 minutes)

:::example Problem 1: Product of non-zero digits
Print the product of the non-zero digits of n. Print 0 if n is 0.

Input: `2405` → Output: `40` (2 × 4 × 5)
:::

:::example Problem 2: Decode a string
A string has letters each followed by a count. Expand it.

Input: `a3b2c1` → Output: `aaabbc`; `x12` → twelve x's
:::

## Answer key

| Q | Answer | Q | Answer |
| --- | --- | --- | --- |
| 1 | 120 | 17 | (b) fast |
| 2 | ₹460 | 18 | (b) arrogant |
| 3 | 42 | 19 | "have" → "has" |
| 4 | 9 days | 20 | in |
| 5 | 25 m/s | 21 | The project will be completed by the team. |
| 6 | ₹1,050 | 22 | (b) study hard |
| 7 | 45 | 23 | (b) illiterate |
| 8 | 1/4 (only E) | 24 | (b) receive |
| 9 | 63 (× 2 + 1) | 25 | 6 |
| 10 | EPH (+1) | 26 | 13 |
| 11 | P (+2, +3, +4, +5) | 27 | (b) queue |
| 12 | Cube (it is 3-D) | 28 | (b) ORDER BY |
| 13 | 26th | 29 | 8 |
| 14 | 15° | 30 | (c) C |
| 15 | Uncle (father's brother) | 31 | 2.5 |
| 16 | 5 km | 32 | Domain Name System |

**Scoring guide:** aim for at least 6 of 8 in every part. Any part below 5 needs more practice, because each section has its own cut-off.

### Automata Fix answer

**The bug:** `s = n % 10` replaces the sum with the current digit, so it prints only the last digit processed (4). It must add: `s += n % 10`.

```python
n = int(input())
s = 0
while n > 0:
    s += n % 10
    n //= 10
print(s)
```

### Coding solutions

Both solutions have been tested on the sample and edge-case inputs.

```python
n = input().strip()
product = 1
found = False
for d in n:
    if d != "0":
        product *= int(d)
        found = True
print(product if found else 0)
```

```python
s = input().strip()
out = []
i = 0
while i < len(s):
    ch = s[i]
    i += 1
    num = ""
    while i < len(s) and s[i].isdigit():
        num += s[i]
        i += 1
    out.append(ch * int(num))
print("".join(out))
```

The decoder reads all the digits after a letter, so counts of 10 or more (like `x12`) work too.

:::practice aptitude
Take more timed tests in the Aptitude Trainer.
:::

:::practice leetcode focus=basics
Practise more coding problems in Coding Practice.
:::
