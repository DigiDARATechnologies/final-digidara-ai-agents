---
title: Advanced Quantitative Ability (Digital and Prime)
summary: The harder, multi-step quant questions of the NQT Advanced section, with TCS-style practice and full solutions.
takeaways:
- Advanced questions combine two topics or add a twist to a basic formula
- Write the equation first; most questions are two short steps
- With about 25 minutes for the section, skip anything that needs a long table
---
## What changes in the Advanced section

The Advanced aptitude section (about 15 questions in about 25 minutes, as reported) uses the same topics as Foundation, but each question needs **two or three steps** or has a twist: wages shared by work done, half-yearly interest, replacement in mixtures, overtaking trains, constraints in arrangements and small data tables.

A good Advanced score, together with your coding result, decides whether you are considered for **Digital** or **Prime**.

The questions below are written in the TCS style for practice. They are not copied from any real paper. Every answer has been checked.

## Practice questions with solutions

:::example Wages by work done
A and B together finish a job in 8 days; A alone takes 12 days. They are paid ₹2,400 for the job. What is B's share?

**Solution.** B's rate = 1/8 − 1/12 = 1/24. A's rate = 1/12 = 2/24. Work is shared 2 : 1, so B gets 1/3 × 2400 = **₹800**.
:::

:::example Half-yearly compounding
Find the compound interest on ₹8,000 at 10% per year for 1 year, compounded half-yearly.

**Solution.** Half-yearly: rate 5% for 2 periods. Amount = 8000 × 1.05² = 8820. Interest = **₹820** (more than the ₹800 of yearly compounding).
:::

:::example Probability without replacement
A bag has 5 red and 3 blue balls. Two balls are drawn at random. What is the probability that both are red?

**Solution.** C(5,2) / C(8,2) = 10 / 28 = **5/14**.
:::

:::example Arrangement with a condition
In how many ways can the letters of APPLE be arranged so that the vowels are always together?

**Solution.** Treat A and E as one block: [AE], P, P, L = 4 units with P repeated: 4!/2! = 12. The block can be AE or EA: 12 × 2 = **24**.
:::

:::example Large remainder
What is the remainder when 17²³ is divided by 16?

**Solution.** 17 = 16 + 1 leaves remainder 1, so any power of 17 also leaves **1**.
:::

:::example Same remainder for several divisors
Find the smallest number that leaves remainder 3 when divided by 5, 6 or 8.

**Solution.** LCM(5, 6, 8) = 120. The number is 120 + 3 = **123**.
:::

:::example Train overtaking
A 200 m train at 72 km/h overtakes a 100 m train going the same way at 54 km/h. How long does overtaking take?

**Solution.** Relative speed = 72 − 54 = 18 km/h = 5 m/s. Distance = 200 + 100 = 300 m. Time = 300 / 5 = **60 seconds**.
:::

:::example Repeated replacement
A container has 80 litres of milk. 8 litres are taken out and replaced with water. This is done once more. How much milk is left?

**Solution.** Each time, 8/80 = 1/10 of the mixture is replaced, so milk is multiplied by 9/10. Milk = 80 × (9/10)² = **64.8 litres**.
:::

:::example Ages
The sum of the ages of a father and son is 50. Five years ago the father was 7 times as old as the son. Find their ages.

**Solution.** F + S = 50 and F − 5 = 7(S − 5), so F = 7S − 30. Then 8S − 30 = 50, S = 10 and F = **40** (son **10**).
:::

:::example False weight
A dealer sells at cost price but uses a 900 g weight instead of 1 kg. What is his gain percentage?

**Solution.** He gives 900 g but charges for 1000 g. Gain = 100/900 × 100 = **11 1/9 %** (about 11.11%).
:::

:::example Two equations
The sum of two numbers is 25 and their difference is 7. What is their product?

**Solution.** The numbers are (25 + 7)/2 = 16 and (25 − 7)/2 = 9. Product = **144**.
:::

:::example Pipe with a leak
A pipe fills a tank in 6 hours. Because of a leak, it takes 8 hours. How long would the leak take to empty the full tank?

**Solution.** Leak rate = 1/6 − 1/8 = 1/24. The leak empties it in **24 hours**.
:::

:::example Rectangle from perimeter and diagonal
A rectangle has a perimeter of 46 cm and a diagonal of 17 cm. Find its area.

**Solution.** l + w = 23 and l² + w² = 289. (l + w)² = l² + w² + 2lw, so 529 = 289 + 2lw and lw = **120 cm²**.
:::

:::example Small data table
A company's sales (₹ lakh) were: 2021: 120, 2022: 150, 2023: 180, 2024: 135.
(a) By what percent did sales fall from 2023 to 2024? (b) What is the average yearly sales?

**Solution.** (a) (180 − 135)/180 × 100 = **25%**. (b) (120 + 150 + 180 + 135)/4 = 585/4 = **₹146.25 lakh**.
:::

:::example Arithmetic progression
Find the sum of the first 20 terms of 3, 7, 11, 15, …

**Solution.** a = 3, d = 4, n = 20. Sum = n/2 × (2a + (n − 1)d) = 10 × (6 + 76) = **820**.
:::

:::example Meeting point
Two cities are 300 km apart. Two cars start at the same time towards each other at 40 km/h and 60 km/h. When and where do they meet?

**Solution.** Closing speed = 100 km/h, so they meet after **3 hours**, at 40 × 3 = **120 km** from the slower car's city.
:::

## Formulas for the Advanced section

:::formula
- Wages are shared in the ratio of work done (rate × days)
- Half-yearly compounding: rate/2, periods × 2
- After n replacements: left = original × (1 − removed/total)ⁿ
- False weight gain % = (true − false) / false × 100
- AP sum = n/2 × (2a + (n − 1)d)
- Same direction: relative speed = difference; opposite: sum
:::

:::practice aptitude sets=advanced-quant
Practise Advanced-level aptitude in the Aptitude Trainer.
:::
