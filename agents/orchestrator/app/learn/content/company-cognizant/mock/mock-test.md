---
title: Mock test (Cognizant)
summary: A full practice test in the Cognizant pattern: 32 aptitude, verbal, SQL and web questions and 2 coding problems, with answers, explanations and tested solutions.
takeaways:
- Take the 32 questions in 35 minutes, then the coding part in 45 minutes
- GenC candidates can skip Parts D and E; GenC Next and Pro candidates should take everything
- Review every mistake and redo it a week later
---
## How to take this test

| Part | Questions | Time |
| --- | --- | --- |
| A. Quantitative aptitude | 8 | 10 min |
| B. Logical reasoning | 8 | 8 min |
| C. Verbal ability | 6 | 5 min |
| D. SQL (GenC Next and Pro) | 5 | 6 min |
| E. Web basics (GenC Next and Pro) | 5 | 6 min |
| F. Coding | 2 | 45 min |

Write your answers on paper first, then check them with the answer key. The questions are written in the Cognizant style for practice; every answer has been checked.

## Part A: Quantitative aptitude

**Q1.** What is 30% of 250?

**Q2.** A ₹600 item is sold at a 15% discount. What is the selling price?

**Q3.** What is 5/8 of 96?

**Q4.** A can finish a job in 9 days and B in 18 days. How long will they take together?

**Q5.** Convert 36 km/h to metres per second.

**Q6.** Find the simple interest on ₹2,500 at 8% per year for 3 years.

**Q7.** In how many ways can 3 people be chosen from 8?

**Q8.** Three coins are tossed. What is the probability of exactly 2 heads?

## Part B: Logical reasoning

**Q9.** 2, 5, 11, 23, ?

**Q10.** If CAT is written as DBU, how is FISH written?

**Q11.** Pointing to a woman, Rahul says, "She is the daughter of my mother's only son." How is the woman related to Rahul?

**Q12.** In a row of 35 students, Kavya is 12th from the left. What is her position from the right?

**Q13.** What is the angle between the hands of a clock at 4:30?

**Q14.** What day of the week was 31 March 2026?

**Q15.** Statements: Some laptops are tablets. All tablets are phones. Conclusion: Some laptops are phones. Does it follow?

**Q16.** A man walks 8 km east and then 6 km north. How far is he from the start in a straight line?

## Part C: Verbal ability

**Q17.** Find the error: "The list of selected candidates (A) / have been (B) / put up on (C) / the notice board. (D)"

**Q18.** He is interested ___ machine learning. (in / on / at)

**Q19.** Choose the synonym of **ABUNDANT**: (a) scarce (b) plentiful (c) tiny (d) empty

**Q20.** Choose the antonym of **EXPAND**: (a) grow (b) widen (c) shrink (d) extend

**Q21.** I ___ here since 2023. (live / am living / have been living)

**Q22.** Arrange in order: P: She was given a project in her first month. Q: Asha joined Cognizant as a GenC. R: Then she completed her training. S: The client praised her work.

## Part D: SQL (GenC Next and Pro)

Use the tables `customers(id, name, city)` and `orders(id, customer_id, amount, order_date)`.

**Q23.** Which clause filters groups after GROUP BY?

**Q24.** Write a query to list the customers who have never placed an order.

**Q25.** What does `SELECT COUNT(*) FROM orders WHERE amount > 1000;` return?

**Q26.** Which join returns every customer, even those with no orders?

**Q27.** Write a query for the total amount spent by each customer, highest first.

## Part E: Web basics (GenC Next and Pro)

**Q28.** Which HTML tag creates a hyperlink?

**Q29.** Which CSS property adds space inside an element's border?

**Q30.** What does `console.log("2" + 2);` print in JavaScript?

**Q31.** What does `console.log(2 === "2");` print?

**Q32.** Which JavaScript method selects the first element that matches a CSS selector?

## Part F: Coding (45 minutes)

:::example Coding 1: Happy number
Replace a number with the sum of the squares of its digits, and repeat. If it reaches 1, print `Happy`; if it loops forever without reaching 1, print `Not happy`.

Input: `19` → `Happy` (1 + 81 = 82 → 68 → 100 → 1); `2` → `Not happy`
:::

:::example Coding 2: Count overlapping occurrences
Print how many times the second string appears in the first, counting overlapping matches.

Input: `aaaa` and `aa` → Output: `3`
:::

## Answer key

| Q | Answer | Explanation |
| --- | --- | --- |
| 1 | 75 | 250 × 30 / 100 |
| 2 | ₹510 | 85% of 600 |
| 3 | 60 | 96 / 8 × 5 |
| 4 | 6 days | 1/9 + 1/18 = 3/18 = 1/6 |
| 5 | 10 m/s | 36 × 5/18 |
| 6 | ₹600 | 2,500 × 8 × 3 / 100 |
| 7 | 56 | C(8, 3) = 8 × 7 × 6 / 6 |
| 8 | 3/8 | HHT, HTH, THH out of 8 outcomes |
| 9 | 47 | Each term × 2 + 1 |
| 10 | GJTI | Each letter moves one step forward |
| 11 | Daughter | Her mother's only son is Rahul himself |
| 12 | 24th | 35 − 12 + 1 |
| 13 | 45° | Hour hand at 135° (30 × 4.5), minute hand at 180°; 180 − 135 = 45 |
| 14 | Tuesday | 1 March 2026 was a Sunday, so 29 March was a Sunday |
| 15 | Yes | The laptops that are tablets are also phones |
| 16 | 10 km | √(8² + 6²) = √100 |
| 17 | B | The subject is "the list" (singular): "has been" |
| 18 | in | "Interested in" |
| 19 | (b) plentiful | |
| 20 | (c) shrink | |
| 21 | have been living | "Since" with an action continuing to now |
| 22 | Q, R, P, S | Joined → training → project → praise |
| 23 | HAVING | WHERE filters rows before grouping |
| 24 | See below | LEFT JOIN and IS NULL, or NOT IN |
| 25 | One number | The count of orders above 1,000 |
| 26 | LEFT JOIN | With customers as the left table |
| 27 | See below | GROUP BY with ORDER BY total DESC |
| 28 | `<a>` | With the `href` attribute |
| 29 | padding | Margin is outside the border |
| 30 | 22 | `+` with a string joins text |
| 31 | false | `===` also compares the type |
| 32 | `document.querySelector()` | `querySelectorAll()` returns all matches |

SQL answers for Q24 and Q27:

```sql
-- Q24: customers with no orders
SELECT c.name
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.id IS NULL;

-- Q27: total spent by each customer
SELECT c.name, SUM(o.amount) AS total
FROM customers c
JOIN orders o ON o.customer_id = c.id
GROUP BY c.id, c.name
ORDER BY total DESC;
```

## Coding solutions

Both solutions have been tested on the sample and edge-case inputs.

```python
n = int(input())
seen = set()
while n != 1 and n not in seen:
    seen.add(n)
    n = sum(int(d) ** 2 for d in str(n))
print("Happy" if n == 1 else "Not happy")
```

A set remembers every number seen. If a number repeats, the process is in a loop and will never reach 1.

```python
s = input().strip()
t = input().strip()
print(sum(1 for i in range(len(s) - len(t) + 1) if s[i:i + len(t)] == t))
```

Check every starting position. Using `s.count(t)` would give 2 for `aaaa` and `aa`, because `count` skips overlapping matches.

:::practice aptitude
Take more timed tests in the Aptitude Trainer.
:::

:::practice leetcode focus=basics
Practise more coding problems in Coding Practice.
:::
