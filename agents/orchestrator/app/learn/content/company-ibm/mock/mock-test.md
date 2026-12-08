---
title: Mock test (IBM)
summary: A full practice test in the IBM pattern: 12 cognitive, 8 English and 10 technical and SQL questions, plus 2 coding problems, with answers and tested solutions.
takeaways:
- Take the 30 questions in 30 minutes, then the coding part in 45 minutes
- The cognitive questions practise the skills of IBM's games, not the games themselves
- Review every mistake and redo it a week later
---
## How to take this test

| Part | Questions | Time |
| --- | --- | --- |
| A. Cognitive skills | 12 | 12 min |
| B. English | 8 | 8 min |
| C. Technical and SQL | 10 | 10 min |
| D. Coding | 2 | 45 min |

Write your answers on paper, then check them with the answer key. The questions are written in the IBM style for practice; every answer has been checked by computation.

## Part A: Cognitive skills

**Q1.** Target **42**. Which of these equal the target? 6 × 7 · 50 − 8 · 84 ÷ 2 · 6 × 6 + 6 · 40 + 3

**Q2.** Order from smallest to largest: 9 × 4 · 100 ÷ 4 · 6 × 5 + 2 · 45 − 12

**Q3.** What is 3 + 4 × 5 − 6 ÷ 2?

**Q4.** What is the fewest number of moves from S to E? (Move up, down, left or right; # is a wall.)

```text
S . # .
. . # .
. . . .
# # . E
```

**Q5.** What does this grid look like after a 90° clockwise rotation?

```text
. X .
X X .
. . .
```

**Q6.** True, false or cannot say? "Every certified engineer can deploy to production. Ravi deployed to production today." Statement: Ravi is a certified engineer.

**Q7.** 4, 9, 16, 25, 36, ?

**Q8.** 5, 11, 23, 47, ?

**Q9.** What is 25% of 640?

**Q10.** A can finish a job in 10 days and B in 15 days. How many days do they take together?

**Q11.** Find the simple interest on ₹6,000 at 5% per year for 3 years.

**Q12.** A 180 m train runs at 54 km/h. How many seconds does it take to pass a pole?

## Part B: English

**Q13.** Choose the correct sentence: (a) The team are ready. (b) The team is ready. (c) The team were being ready.

**Q14.** There were ___ bugs in this release than in the last. (less / fewer / lesser)

**Q15.** The new version is faster ___ the old one. (then / than / from)

**Q16.** Choose the correct sentence: (a) I have joined the course last year. (b) I joined the course last year. (c) I had join the course last year.

**Q17.** Synonym of **OBSOLETE**: (a) modern (b) outdated (c) useful (d) rare

**Q18.** Antonym of **EXPAND**: (a) enlarge (b) contract (c) extend (d) grow

**Q19.** Choose the correctly spelt word: (a) definately (b) definitely (c) definitly (d) defenitely

**Q20.** Complete with the parallel form: "Her job involves writing code, reviewing pull requests and ___ new joiners." (to mentor / mentoring / mentors)

## Part C: Technical and SQL

**Q21.** Which data structure gives O(1) average lookup by key?

**Q22.** What is the time complexity of merge sort?

**Q23.** Which SQL clause removes duplicate rows from a result?

**Q24.** For salaries 90, 80, 80, 70, what does DENSE_RANK give the salary 70 (highest first)?

**Q25.** Which join returns only the rows that match in both tables?

**Q26.** What does `SELECT COUNT(*) FROM employees WHERE salary > 60000;` return?

**Q27.** Which HTTP method is normally used to create a new resource in a REST API?

**Q28.** What is the main difference between a container and a virtual machine?

**Q29.** Which OOP principle is used when a subclass provides its own version of a parent method?

**Q30.** Which cloud model mixes on-premises or private cloud with public cloud?

## Part D: Coding (45 minutes)

:::example Coding 1: Pairs with a given difference
Print how many pairs of **distinct values** differ by exactly k.

Input: `5 2`, `1 5 3 4 2` → Output: `3` (1 and 3, 3 and 5, 2 and 4)
:::

:::example Coding 2: Pangram
Print `Yes` if the sentence uses every letter of the alphabet at least once, ignoring case.

Input: `The quick brown fox jumps over the lazy dog` → `Yes`
:::

## Answer key

| Q | Answer | Explanation |
| --- | --- | --- |
| 1 | 6 × 7, 50 − 8, 84 ÷ 2, 6 × 6 + 6 | 40 + 3 is 43 |
| 2 | 100 ÷ 4, 6 × 5 + 2, 45 − 12, 9 × 4 | 25, 32, 33, 36 |
| 3 | 20 | 3 + 20 − 3 |
| 4 | 6 | Down 2, right 2, down 1, right 1 (or right along the third row, then down) |
| 5 | `. X .` / `. X X` / `. . .` | The left column becomes the top row, read from the bottom up |
| 6 | Cannot say | The text says certified engineers can deploy, not that only they can |
| 7 | 49 | Squares: 7² |
| 8 | 95 | Each term × 2 + 1 |
| 9 | 160 | A quarter of 640 |
| 10 | 6 days | 1/10 + 1/15 = 1/6 |
| 11 | ₹900 | 6,000 × 5 × 3 / 100 |
| 12 | 12 seconds | 54 km/h = 15 m/s; 180 / 15 |
| 13 | (b) | A collective noun usually takes a singular verb |
| 14 | fewer | "Bugs" can be counted |
| 15 | than | Comparison |
| 16 | (b) | "Last year" is a finished time: simple past |
| 17 | (b) outdated | |
| 18 | (b) contract | |
| 19 | (b) definitely | |
| 20 | mentoring | Matches "writing" and "reviewing" |
| 21 | Hash table (hash map) | |
| 22 | O(n log n) | In every case |
| 23 | DISTINCT | |
| 24 | 3 | 90 → 1, 80 → 2, 80 → 2, 70 → 3 |
| 25 | INNER JOIN | |
| 26 | One number | The count of employees earning over 60,000 |
| 27 | POST | |
| 28 | A container shares the host OS kernel | A VM runs a full guest operating system |
| 29 | Polymorphism (method overriding) | |
| 30 | Hybrid cloud | |

## Coding solutions

Both solutions have been tested on the sample and edge-case inputs.

```python
n, k = map(int, input().split())
a = set(map(int, input().split()))
print(sum(1 for x in a if x + k in a))
```

Putting the values in a set removes duplicates and gives O(1) checks: for each value x, check whether x + k is present. For `1 1 2 2` with k = 1 the answer is 1, because only the distinct pair (1, 2) counts.

```python
s = input().lower()
print("Yes" if set("abcdefghijklmnopqrstuvwxyz") <= set(s) else "No")
```

The alphabet set must be a subset of the sentence's letters. Lower-casing first makes `T` and `t` count as the same letter.

:::practice aptitude
Take more timed tests in the Aptitude Trainer.
:::

:::practice leetcode focus=basics
Practise more coding problems in Coding Practice.
:::
