---
title: Mock test 2 — Advanced (12 questions + 2 coding)
summary: An Advanced-section mock for Digital and Prime with 12 aptitude and reasoning questions and 2 coding problems, followed by full solutions and tested code.
takeaways:
- Give 25 minutes to the 12 questions and 60 minutes to the two coding problems
- Solve one coding problem fully before starting the second
- Compare your code with the tested solution and test edge cases
---
## How to take this test

- **Part A:** 12 questions in **25 minutes**.
- **Part B:** 2 coding problems in **60 minutes**, in any language.
- Check your answers with the solutions at the end.

The questions are written in the TCS style for practice. They are not copied from any real paper. Every answer and solution has been checked.

## Part A: Advanced aptitude and reasoning

**Q1.** A, B and C can finish a job in 10, 12 and 15 days. How long will they take together?
(a) 3 days (b) 4 days (c) 5 days (d) 6 days

**Q2.** The price of sugar rises by 25%. By what percent must a family reduce consumption to keep spending the same?
(a) 25% (b) 20% (c) 15% (d) 30%

**Q3.** Find the compound interest on ₹10,000 at 10% per year for 3 years, compounded annually.
(a) ₹3,000 (b) ₹3,310 (c) ₹3,100 (d) ₹3,410

**Q4.** In how many ways can 5 people sit in a row if A and B must sit together?
(a) 24 (b) 48 (c) 120 (d) 60

**Q5.** Two dice are thrown. What is the probability that the sum is 7?
(a) 1/6 (b) 5/36 (c) 1/12 (d) 7/36

**Q6.** Two numbers are in the ratio 3 : 4 and their LCM is 84. What is their sum?
(a) 42 (b) 49 (c) 56 (d) 63

**Q7.** A man rows 12 km downstream in 2 hours and 12 km upstream in 3 hours. What is the speed of the stream?
(a) 1 km/h (b) 2 km/h (c) 3 km/h (d) 5 km/h

**Q8.** Equal weights of two alloys are melted together. In the first, copper : zinc = 3 : 2; in the second, 1 : 4. What is copper : zinc in the new alloy?
(a) 1 : 1 (b) 2 : 3 (c) 3 : 2 (d) 4 : 6

**Q9.** P, Q, R, S and T sit in a row facing north. R sits at one end. Q sits second to the right of R. T sits immediately to the right of Q. P does not sit next to R. Who sits in the middle?
(a) P (b) Q (c) S (d) T

**Q10.** '#' means "brother of" and '@' means "mother of". What does A @ B # C mean?
(a) A is the sister of C (b) A is the mother of C (c) C is the mother of A (d) A is the aunt of C

**Q11.** Find the next number: 3, 5, 9, 17, 33, ?
(a) 49 (b) 64 (c) 65 (d) 66

**Q12.** What is the value of x?
I. 2x + 3 = 11. II. x² = 16.
(a) I alone is sufficient (b) II alone is sufficient (c) Both together are needed (d) Either alone is sufficient

## Part B: Coding

:::example Problem 1: Digits that divide the number
Given a positive integer N, count how many of its digits divide N exactly. Ignore the digit 0.

Input: `1012` → Output: `3` (the digits 1, 1 and 2 divide 1012)
:::

:::example Problem 2: Best day to buy and sell
Given the share prices for n days, find the maximum profit from one buy followed by one sell. Print 0 if no profit is possible.

Input: `6` then `7 1 5 3 6 4` → Output: `5` (buy at 1, sell at 6)
:::

---

## Answers and solutions

| Q | Ans | Q | Ans | Q | Ans |
| --- | --- | --- | --- | --- | --- |
| 1 | b | 5 | a | 9 | b |
| 2 | b | 6 | b | 10 | b |
| 3 | b | 7 | a | 11 | c |
| 4 | b | 8 | b | 12 | a |

:::example Solutions: Part A
**Q1.** 1/10 + 1/12 + 1/15 = (6 + 5 + 4)/60 = 1/4, so **4 days**. **Q2.** 25/125 × 100 = **20%**. **Q3.** 10000 × 1.1³ = 13310, so CI = **₹3,310**. **Q4.** Treat A and B as one unit: 4! × 2 = **48**. **Q5.** (1,6), (2,5), (3,4), (4,3), (5,2), (6,1) = 6/36 = **1/6**. **Q6.** Numbers 3k and 4k have LCM 12k = 84, so k = 7: 21 and 28, sum **49**. **Q7.** Down = 6, up = 4, stream = (6 − 4)/2 = **1 km/h**. **Q8.** Copper = (3/5 + 1/5)/2 = 2/5 of the mix, zinc 3/5: **2 : 3**.

**Q9.** If R were at the right end, nobody could sit second to its right, so R = seat 1, Q = 3, T = 4. P is not next to R, so P = 5 and S = 2. Middle = **Q**. **Q10.** A is B's mother and B is C's brother, so A is **C's mother**. **Q11.** Each term × 2 − 1: **65**. **Q12.** I gives x = 4; II gives 4 or −4: **I alone**.
:::

### Problem 1 solution

```python
n = input().strip()
value = int(n)
print(sum(1 for d in n if d != "0" and value % int(d) == 0))
```

Read the number as text to loop over its digits, skip 0 (division by zero), and count digits that divide the number.

### Problem 2 solution

```python
n = int(input())
prices = list(map(int, input().split()))
lowest = prices[0]
best = 0
for p in prices[1:]:
    best = max(best, p - lowest)
    lowest = min(lowest, p)
print(best)
```

Track the lowest price so far; on each day, the best profit is today's price minus that lowest price. One pass, O(n). If prices only fall, the answer stays 0.

:::practice leetcode focus=advanced
Practise more problems at this level in Coding Practice.
:::
