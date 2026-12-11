---
title: Mock test (Wipro Elite NLTH)
summary: A full practice test in the Wipro pattern: 24 aptitude questions, an essay topic and 2 coding problems, with answers and tested solutions.
takeaways:
- Take it in one sitting: 24 minutes for aptitude, 20 for the essay, 60 for coding
- Check your answers only after finishing each part
- Redo every question you got wrong one week later
---
## How to take this test

| Part | Questions | Time |
| --- | --- | --- |
| A. Quantitative | 8 | 8 min |
| B. Logical | 8 | 8 min |
| C. Verbal | 8 | 8 min |
| D. Essay | 1 | 20 min |
| E. Coding | 2 | 60 min |

Use a timer and a rough sheet. Write your answers down, then check them against the answer key at the end. The questions are written in the Wipro style for practice; every answer has been checked.

## Part A: Quantitative (8 minutes)

**Q1.** A number increased by 25% becomes 150. What is the number?

**Q2.** An item bought for ₹500 is sold for ₹575. Find the profit percentage.

**Q3.** Two numbers are in the ratio 3 : 5 and their sum is 64. Find the larger number.

**Q4.** A can do a job in 10 days and B in 15 days. How long will they take together?

**Q5.** A train 150 m long runs at 54 km/h. How long does it take to pass a pole?

**Q6.** Find the simple interest on ₹5,000 at 8% per year for 3 years.

**Q7.** In how many ways can 3 people be chosen from 7?

**Q8.** Two dice are thrown. What is the probability that the sum is 7?

## Part B: Logical (8 minutes)

**Q9.** 2, 6, 12, 20, 30, ?

**Q10.** If PEN is coded as QFO, how is INK coded?

**Q11.** A, C, F, J, O, ?

**Q12.** In a row of 30 children, Ravi is 12th from the left. What is his position from the right?

**Q13.** Today is Monday. What day will it be after 61 days?

**Q14.** What is the angle between the clock hands at 2:30?

**Q15.** Neha says, pointing to a man, "He is the only son of my mother." How is the man related to Neha?

**Q16.** Amit walks 5 km south, turns left and walks 3 km, then turns left and walks 5 km. Where is he from his starting point?

## Part C: Verbal (8 minutes)

**Q17.** Find the error: "One of my friends are a doctor."

**Q18.** Choose the synonym of **enormous**: (a) tiny (b) huge (c) weak

**Q19.** Choose the antonym of **ancient**: (a) old (b) modern (c) historic

**Q20.** She has lived in Pune ___ 2019. (for / since / from)

**Q21.** He apologised ___ being late. (for / of / on)

**Q22.** Change to passive voice: "Ravi wrote the letter."

**Q23.** Arrange in order. P: He boarded the train. Q: He bought a ticket. R: He reached the station. S: The train left on time.

**Q24.** What does the idiom **"a piece of cake"** mean? (a) a dessert (b) something very easy (c) a small share

## Part D: Essay (20 minutes)

Write 250 – 300 words on:

**"Artificial intelligence will create more jobs than it destroys." Do you agree?**

Use the four-paragraph structure from the **Essay writing** lesson. Check spelling and grammar in the last 4 minutes.

## Part E: Coding (60 minutes)

:::example Problem 1: Sum of prime digits
Print the sum of the digits of n that are prime (2, 3, 5 or 7).

Input: `2753` → Output: `17`; `1460` → `0`
:::

:::example Problem 2: Compress ranges
Given n integers, print them sorted with runs of consecutive numbers shown as `start-end`, separated by commas.

Input: `8` then `1 2 3 5 7 8 9 11` → Output: `1-3,5,7-9,11`
:::

## Answer key

| Q | Answer | Q | Answer | Q | Answer |
| --- | --- | --- | --- | --- | --- |
| 1 | 120 | 9 | 42 (n × (n + 1)) | 17 | "are" → "is" |
| 2 | 15% | 10 | JOL (+1) | 18 | (b) huge |
| 3 | 40 | 11 | U (+2, +3, +4, +5, +6) | 19 | (b) modern |
| 4 | 6 days | 12 | 19th | 20 | since |
| 5 | 10 seconds | 13 | Saturday (61 = 8 weeks + 5 days) | 21 | for |
| 6 | ₹1,200 | 14 | 105° | 22 | The letter was written by Ravi. |
| 7 | 35 | 15 | Brother | 23 | R Q P S |
| 8 | 1/6 | 16 | 3 km east | 24 | (b) something very easy |

**Scoring guide:** 18 or more out of 24 is a strong score. Below 15, revise the lessons for your weakest part.

### Coding solutions

Both solutions have been tested on the sample and edge-case inputs.

```python
n = input().strip()
print(sum(int(d) for d in n if d in "2357"))
```

```python
n = int(input())
a = sorted(set(map(int, input().split())))
parts = []
start = prev = a[0]
for x in a[1:] + [None]:
    if x is not None and x == prev + 1:
        prev = x
        continue
    parts.append(str(start) if start == prev else f"{start}-{prev}")
    if x is not None:
        start = prev = x
print(",".join(parts))
```

The second solution adds `None` at the end so that the last run is printed inside the loop.

:::practice aptitude
Take more timed tests in the Aptitude Trainer.
:::

:::practice leetcode focus=basics
Practise more coding problems in Coding Practice.
:::
