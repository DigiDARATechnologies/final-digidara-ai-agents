---
title: Mock test (LTM)
summary: A full practice test in the LTM (LTIMindtree) pattern: 32 questions across quantitative, logical, verbal and computer science sections, a paragraph task and 2 coding problems, with answers and tested solutions.
takeaways:
- Time each section separately: 8 minutes for 8 questions
- Do not go back to a finished section, as in the real test
- Review every mistake and redo it a week later
---
## How to take this test

| Section | Questions | Time |
| --- | --- | --- |
| A. Quantitative | 8 | 8 min |
| B. Logical | 8 | 8 min |
| C. Verbal | 8 | 8 min |
| D. Computer science | 8 | 8 min |
| E. Paragraph writing (some drives) | 1 | 12 min |
| F. Coding (some drives) | 2 | 30 min |

The questions are written in the LTM style for practice; every answer has been checked.

## Section A: Quantitative (8 minutes)

**Q1.** Find 12.5% of 640.

**Q2.** An item bought for ₹250 is sold for ₹300. Find the profit percentage.

**Q3.** A : B = 3 : 4 and B : C = 2 : 3. Find A : B : C.

**Q4.** 15 workers finish a job in 20 days. How many days will 25 workers take?

**Q5.** Convert 108 km/h into m/s.

**Q6.** Find the simple interest on ₹8,000 at 6% per year for 5 years.

**Q7.** In how many ways can the letters of LTM be arranged?

**Q8.** A die is rolled. What is the probability of getting a number greater than 4?

## Section B: Logical (8 minutes)

**Q9.** 1, 4, 13, 40, ?

**Q10.** If ROSE is coded as TQUG, how is LILY coded?

**Q11.** Find the odd one out: Square, Rectangle, Rhombus, Circle.

**Q12.** In a class of 25, Meera is 8th from the top. What is her rank from the bottom?

**Q13.** What is the angle between the clock hands at 3:30?

**Q14.** 1 January 2027 is a Friday. What day is 1 February 2027?

**Q15.** A is the mother of B. B is the sister of C. How is A related to C?

**Q16.** A man walks 12 km north and then 5 km east. How far is he from the start?

## Section C: Verbal (8 minutes)

**Q17.** Choose the synonym of **ample**: (a) scarce (b) plenty (c) small

**Q18.** Choose the antonym of **permanent**: (a) lasting (b) temporary (c) stable

**Q19.** Find the error: "Everyone have done their part."

**Q20.** She is capable ___ leading the team. (of / for / to)

**Q21.** Change to passive: "Someone stole my bag."

**Q22.** "Under the weather" means: (a) outdoors (b) slightly unwell (c) very happy

**Q23.** One word for "a list of items to be discussed at a meeting": (a) minutes (b) agenda (c) memo

**Q24.** Choose the correct spelling: (a) accomodate (b) accommodate (c) acommodate

## Section D: Computer science (8 minutes)

**Q25.** Which normal form removes partial dependency? (a) 1NF (b) 2NF (c) 3NF

**Q26.** Which SQL keyword removes duplicate rows from a result?

**Q27.** What does `print(type(3 / 2))` print in Python?

**Q28.** What is the default value of an `int` field (instance variable) in Java?

**Q29.** What is the time complexity of binary search?

**Q30.** What does HTTP status code 404 mean?

**Q31.** Which is **not** a NoSQL database? (a) MongoDB (b) Cassandra (c) MySQL

**Q32.** What is the full form of API?

## Section E: Paragraph writing (12 minutes)

Write a paragraph of 120 – 180 words on:

**"Cloud computing has changed how businesses work."**

Use the structure from the **Verbal and paragraph writing** lesson: topic sentence, two reasons with examples, conclusion.

## Section F: Coding (30 minutes)

:::example Problem 1: Count multiples in a range
Print how many numbers from a to b (inclusive) are divisible by k.

Input: `1 20 3` → Output: `6` (3, 6, 9, 12, 15, 18)
:::

:::example Problem 2: Remove adjacent duplicates
Repeatedly remove pairs of equal adjacent letters. Print the result, or `Empty` if nothing is left.

Input: `abbaca` → Output: `ca` (remove `bb` → `aaca`, remove `aa` → `ca`)
:::

## Answer key

| Q | Answer | Q | Answer |
| --- | --- | --- | --- |
| 1 | 80 | 17 | (b) plenty |
| 2 | 20% | 18 | (b) temporary |
| 3 | 3 : 4 : 6 | 19 | "have" → "has" |
| 4 | 12 days | 20 | of |
| 5 | 30 m/s | 21 | My bag was stolen. |
| 6 | ₹2,400 | 22 | (b) slightly unwell |
| 7 | 6 (3!) | 23 | (b) agenda |
| 8 | 1/3 (5 or 6) | 24 | (b) accommodate |
| 9 | 121 (× 3 + 1) | 25 | (b) 2NF |
| 10 | NKNA (+2) | 26 | DISTINCT |
| 11 | Circle (no straight sides) | 27 | `<class 'float'>` |
| 12 | 18th | 28 | 0 |
| 13 | 75° | 29 | O(log n) |
| 14 | Monday (31 days = 4 weeks + 3 days) | 30 | Not Found |
| 15 | Mother | 31 | (c) MySQL |
| 16 | 13 km | 32 | Application Programming Interface |

**Scoring guide:** aim for at least 6 of 8 in every section. Any section below 5 needs more practice, because each section has its own cut-off.

### Coding solutions

Both solutions have been tested on the sample and edge-case inputs.

```python
a, b, k = map(int, input().split())
print(b // k - (a - 1) // k)
```

The count of multiples of k up to b is b // k. Subtracting those up to a − 1 leaves the ones in the range: O(1), with no loop.

```python
s = input().strip()
stack = []
for ch in s:
    if stack and stack[-1] == ch:
        stack.pop()
    else:
        stack.append(ch)
print("".join(stack) if stack else "Empty")
```

A stack handles the "repeatedly" part in one pass: when a letter matches the top of the stack, both disappear.

:::practice aptitude
Take more timed tests in the Aptitude Trainer.
:::

:::practice leetcode focus=basics
Practise more coding problems in Coding Practice.
:::
