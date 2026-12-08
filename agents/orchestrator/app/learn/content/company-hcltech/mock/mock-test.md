---
title: Mock test (HCLTech)
summary: A full practice test in the HCLTech pattern: 32 questions across quantitative, logical, verbal and technical sections, plus 2 coding problems, with answers and tested solutions.
takeaways:
- Time each section separately, as in the real test: 8 minutes for 8 questions
- Check answers only after finishing all four sections
- Redo every wrong question one week later
---
## How to take this test

| Section | Questions | Time |
| --- | --- | --- |
| A. Quantitative | 8 | 8 min |
| B. Logical | 8 | 8 min |
| C. Verbal | 8 | 8 min |
| D. Technical | 8 | 8 min |
| E. Coding (optional, as in some drives) | 2 | 25 min |

When a section's time ends, move on even if questions are left; the real test closes each section. The questions are written in the HCLTech style for practice; every answer has been checked.

## Section A: Quantitative (8 minutes)

**Q1.** Find 15% of 20% of 1,000.

**Q2.** A can do a job in 8 days and B in 12 days. How many days will they take together?

**Q3.** A train covers 720 m in 24 seconds. Find its speed in km/h.

**Q4.** Find the simple interest on ₹12,000 at 10% per year for 2 years.

**Q5.** In how many ways can the letters of CODE be arranged?

**Q6.** A card is drawn from a pack of 52. What is the probability that it is a king?

**Q7.** The average of 6 numbers is 50. The average of the first 5 is 40. Find the sixth number.

**Q8.** A farm has hens and rabbits: 40 heads and 100 legs. How many hens are there?

## Section B: Logical (8 minutes)

**Q9.** 4, 8, 16, 32, ?

**Q10.** 1, 3, 6, 10, 15, ?

**Q11.** If BOOK is coded as CPPL, how is PAGE coded?

**Q12.** Find the odd one out: Apple, Mango, Potato, Banana.

**Q13.** 1 January 2026 was a Thursday. What day was 31 January 2026?

**Q14.** What is the angle between the clock hands at 9:00?

**Q15.** Rahul is Neha's brother. Neha is Amit's daughter. How is Rahul related to Amit?

**Q16.** Sita walks 4 km east, turns left and walks 3 km. How far is she from the start?

## Section C: Verbal (8 minutes)

**Q17.** Choose the synonym of **abandon**: (a) keep (b) leave (c) find

**Q18.** Choose the antonym of **victory**: (a) win (b) success (c) defeat

**Q19.** Find the error: "He don't like coffee."

**Q20.** She is good ___ dancing. (in / at / on)

**Q21.** Change to passive: "They built this bridge in 2010."

**Q22.** "Once in a blue moon" means: (a) every night (b) very rarely (c) at midnight

**Q23.** The committee ___ already met. (has / have / having)

**Q24.** Arrange in order. P: She got the offer letter. Q: She cleared the online test. R: She applied for the drive. S: She attended the interviews.

## Section D: Technical (8 minutes)

**Q25.** What does this C code print? `printf("%d", 9 / 2 * 2);`

**Q26.** Which data structure follows LIFO? (a) queue (b) stack (c) linked list

**Q27.** Which key cannot be NULL? (a) foreign key (b) unique key (c) primary key

**Q28.** What is the default port for HTTPS? (a) 80 (b) 443 (c) 21

**Q29.** What does `print(2 ** 3 ** 2)` print in Python?

**Q30.** What does `System.out.println(1 + 2 + "3");` print in Java?

**Q31.** How many edges does a tree with 10 nodes have?

**Q32.** Which algorithm is used for deadlock avoidance? (a) Banker's (b) Round robin (c) Dijkstra's

## Section E: Coding (25 minutes)

:::example Problem 1: String compression
Replace each run of the same character with the character and the run length.

Input: `aaabccdddd` → Output: `a3b1c2d4`
:::

:::example Problem 2: Missing number
The numbers 1 to n are given with one missing (n − 1 numbers). Print the missing number.

Input: `6` then `1 2 4 6 3` → Output: `5`
:::

## Answer key

| Q | Answer | Q | Answer |
| --- | --- | --- | --- |
| 1 | 30 | 17 | (b) leave |
| 2 | 4.8 days (24/5) | 18 | (c) defeat |
| 3 | 108 km/h (30 m/s) | 19 | "don't" → "doesn't" |
| 4 | ₹2,400 | 20 | at |
| 5 | 24 (4!) | 21 | This bridge was built in 2010. |
| 6 | 1/13 | 22 | (b) very rarely |
| 7 | 100 (300 − 200) | 23 | has |
| 8 | 30 hens (and 10 rabbits) | 24 | R Q S P |
| 9 | 64 | 25 | 8 (9 / 2 = 4 in integer division) |
| 10 | 21 (+2, +3, +4, +5, +6) | 26 | (b) stack |
| 11 | QBHF (+1) | 27 | (c) primary key |
| 12 | Potato (a vegetable) | 28 | (b) 443 |
| 13 | Saturday (30 days = 4 weeks + 2 days) | 29 | 512 (`**` works right to left: 3² = 9, 2⁹ = 512) |
| 14 | 90° | 30 | 33 (1 + 2 = 3, then "3" is joined) |
| 15 | Son | 31 | 9 |
| 16 | 5 km | 32 | (a) Banker's |

**Scoring guide:** aim for at least 6 of 8 in every section. A section below 5 needs more practice, even if your total is good, because each section has its own cut-off.

### Coding solutions

Both solutions have been tested on the sample and edge-case inputs.

```python
s = input().strip()
out = []
i = 0
while i < len(s):
    j = i
    while j < len(s) and s[j] == s[i]:
        j += 1
    out.append(s[i] + str(j - i))
    i = j
print("".join(out))
```

```python
n = int(input())
a = list(map(int, input().split()))
print(n * (n + 1) // 2 - sum(a))
```

The second solution uses the formula for the sum of 1 to n: the missing number is the expected sum minus the actual sum. O(n) time and O(1) space.

:::practice aptitude
Take more timed tests in the Aptitude Trainer.
:::

:::practice leetcode focus=basics
Practise more coding problems in Coding Practice.
:::
