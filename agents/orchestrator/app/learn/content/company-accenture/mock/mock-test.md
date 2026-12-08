---
title: Mock test (Accenture)
summary: A full practice test in the Accenture pattern: 30 cognitive and technical questions and 2 coding problems, with answers, explanations and tested solutions.
takeaways:
- Take the 30 questions in 30 minutes, then the coding part in 45 minutes
- Trace pseudocode with a variable table; do not guess
- Review every mistake and redo it a week later
---
## How to take this test

| Part | Questions | Time |
| --- | --- | --- |
| A. English ability | 6 | 6 min |
| B. Critical reasoning and problem solving | 6 | 6 min |
| C. Abstract reasoning | 4 | 4 min |
| D. MS Office and common applications | 4 | 4 min |
| E. Pseudocode | 6 | 6 min |
| F. Network security and cloud | 4 | 4 min |
| G. Coding | 2 | 45 min |

The questions are written in the Accenture style for practice; every answer has been checked.

## Part A: English ability

**Q1.** Find the error: "She don't know the answer."

**Q2.** There were ___ people at the meeting than expected. (less / fewer / little)

**Q3.** Choose the synonym of **robust**: (a) weak (b) strong (c) slow

**Q4.** ___ the heavy rain, the event started on time. (Although / Despite / However)

**Q5.** "We need to **streamline** the approval process." Streamline means:
(a) make simpler and more efficient (b) stop completely (c) make longer

**Q6.** Arrange in order. P: The tester found two bugs. Q: The developer wrote the feature. R: The fixed feature was released. S: The developer fixed the bugs.

## Part B: Critical reasoning and problem solving

**Q7.** A laptop marked ₹2,500 is sold at a 20% discount. Find the selling price.

**Q8.** The average of 6 numbers is 15. A seventh number, 22, is added. Find the new average.

**Q9.** A can do a job in 12 days and B in 6 days. How long will they take together?

**Q10.** A 300 m train runs at 90 km/h. How long does it take to pass a pole?

**Q11.** Statement: "Use our new app to track your daily expenses easily."
Assumptions: I. People want to track their expenses. II. People never use paper to track expenses.
Which is implicit?

**Q12.** Argument: "Since we started daily stand-up meetings, our team has delivered every sprint on time, so stand-ups improved our delivery."
Which statement weakens the argument most?
(a) Team members like stand-ups. (b) At the same time, the team doubled in size and the workload was reduced. (c) Stand-ups take 15 minutes.

## Part C: Abstract reasoning

**Q13.** → ↓ ← ↑ ?

**Q14.** 2 dots, 6 dots, 18 dots, ? dots

**Q15.** Row 1: 3, 4, 7. Row 2: 5, 6, 11. Row 3: 8, 9, ?

**Q16.** Find the odd one out: AC, BD, CE, DG

## Part D: MS Office and common applications

**Q17.** A1 = 5, A2 = "x", A3 = 7, A4 is empty. What does `=COUNT(A1:A4)` return?

**Q18.** Which key starts a PowerPoint slideshow from the first slide?

**Q19.** Which email field hides a recipient from the others?

**Q20.** What does `=ROUND(2.346, 2)` return?

## Part E: Pseudocode

**Q21.**
```text
Integer a = 4, b = 6
a = a + b
b = a - b
a = a - b
Print a, b
```

**Q22.**
```text
Integer s = 0
for (i = 1 to 4)
    s = s + i * i
end for
Print s
```

**Q23.**
```text
Integer x = 9, y = 5
Print (x & y), (x | y)
```

**Q24.**
```text
Function fib(Integer n)
    if (n <= 1)
        return n
    return fib(n - 1) + fib(n - 2)
End Function
Print fib(6)
```

**Q25.**
```text
Integer n = 0, i = 64
while (i > 1)
    i = i / 2
    n = n + 1
end while
Print n
```

**Q26.**
```text
Integer a = 17, b = 5
Print (a / b) * b + (a mod b)
```

## Part F: Network security and cloud

**Q27.** A company uses Microsoft 365 for email and documents. Which cloud model is this?

**Q28.** Malware that encrypts files and demands payment is called: (a) spyware (b) ransomware (c) adware

**Q29.** Which is an example of asymmetric encryption? (a) AES (b) RSA (c) SHA-256

**Q30.** Which part of the CIA triad ensures data is not changed without permission?

## Part G: Coding (45 minutes)

:::example Problem 1: Numbers with exactly three divisors
Return how many numbers from 1 to n have exactly three divisors.

Input: `50` → Output: `4` (4, 9, 25, 49)
:::

:::example Problem 2: Reverse the vowels
Reverse only the vowels in a string, keeping other characters in place.

Input: `Accenture` → Output: `eccunterA`
:::

## Answer key

| Q | Answer | Q | Answer |
| --- | --- | --- | --- |
| 1 | "don't" → "doesn't" | 16 | DG (the others skip one letter) |
| 2 | fewer | 17 | 2 (COUNT counts only numbers) |
| 3 | (b) strong | 18 | F5 |
| 4 | Despite | 19 | BCC |
| 5 | (a) | 20 | 2.35 |
| 6 | Q P S R | 21 | 6 4 (a swap) |
| 7 | ₹2,000 | 22 | 30 (1 + 4 + 9 + 16) |
| 8 | 16 (112 / 7) | 23 | 1 13 |
| 9 | 4 days | 24 | 8 |
| 10 | 12 seconds (300 / 25) | 25 | 6 (64 → 32 → 16 → 8 → 4 → 2 → 1) |
| 11 | Only I | 26 | 17 (3 × 5 + 2) |
| 12 | (b), another possible cause | 27 | SaaS |
| 13 | → (90° clockwise each step) | 28 | (b) ransomware |
| 14 | 54 (× 3) | 29 | (b) RSA |
| 15 | 17 (first + second) | 30 | Integrity |

**Scoring guide:** 24 or more out of 30 is strong. Check each section: a section below 60% needs more practice, because sectional cut-offs are reported.

### Coding solutions

Both solutions have been tested on the sample and edge-case inputs.

```python
n = int(input())
count = 0
p = 2
while p * p <= n:
    if all(p % d for d in range(2, int(p ** 0.5) + 1)):
        count += 1
    p += 1
print(count)
```

Only squares of primes have exactly three divisors (1, p and p²). So the answer is the number of primes p with p² ≤ n, and the loop only goes up to √n.

```python
s = list(input())
vowels = set("aeiouAEIOU")
i, j = 0, len(s) - 1
while i < j:
    if s[i] not in vowels:
        i += 1
    elif s[j] not in vowels:
        j -= 1
    else:
        s[i], s[j] = s[j], s[i]
        i += 1
        j -= 1
print("".join(s))
```

Two pointers move inwards, skipping consonants, and swap each pair of vowels. Upper-case vowels count too.

:::practice aptitude
Take more timed tests in the Aptitude Trainer.
:::

:::practice leetcode focus=basics
Practise more coding problems in Coding Practice.
:::
