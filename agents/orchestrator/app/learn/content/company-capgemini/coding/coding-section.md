---
title: Capgemini coding round
summary: When Capgemini asks for coding, how the round works, and eight problems in the Capgemini style with tested solutions.
takeaways:
- Coding is reported mainly for the Senior Analyst route and some drives; check your invitation
- Expect about 2 problems in about 45 minutes, judged on hidden test cases
- Arrays, strings and number problems make up most of the questions
---
## When coding appears

Capgemini's standard **Analyst** process is built around the technical test (with pseudocode), the English test and the game-based aptitude test. A separate **coding round** is reported mainly for the higher **Senior Analyst** route and in some drives. If your invitation mentions coding, prepare for:

- About **2 problems in about 45 minutes** (as reported)
- A choice of languages, usually C, C++, Java and Python
- **Hidden test cases**: your marks depend on how many pass, so submit a working version first

:::warning
Print exactly what is asked, in the format shown. Prompts like "Enter the number" or extra spaces can fail every test case.
:::

Even if your drive has no coding round, these problems are good practice for the pseudocode section and the technical interview, where you may be asked to write a short program.

The problems below are written in the Capgemini style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Second largest distinct element
Print the second largest **distinct** value, or -1 if there is none.

Input: `5`, `10 20 20 8 15` → Output: `15`; `7 7 7` → `-1`
:::

```python
n = int(input())
a = list(map(int, input().split()))
first = second = None
for x in a:
    if first is None or x > first:
        first, second = x, first
    elif x != first and (second is None or x > second):
        second = x
print(second if second is not None else -1)
```

One pass, keeping the largest and second largest. Skipping values equal to the largest handles duplicates such as `20 20`.

:::example Count vowels and consonants
Print the number of vowels and the number of consonants in a line. Ignore spaces, digits and punctuation.

Input: `Capgemini India` → Output: `7 7`
:::

```python
s = input()
vowels = consonants = 0
for ch in s.lower():
    if ch in "aeiou":
        vowels += 1
    elif ch.isalpha():
        consonants += 1
print(vowels, consonants)
```

Convert to lower case first so `I` counts as a vowel, and use `isalpha()` so digits and spaces are not counted as consonants.

:::example Armstrong number
Print `Yes` if the number equals the sum of its digits each raised to the power of the number of digits.

Input: `153` → `Yes` (1³ + 5³ + 3³); `154` → `No`; `9474` → `Yes`
:::

```python
n = int(input())
digits = str(n)
total = sum(int(d) ** len(digits) for d in digits)
print("Yes" if total == n else "No")
```

The power is the **number of digits**, not always 3. That is why 9474 (four digits, power 4) is an Armstrong number.

:::example Rotate an array right
Rotate the array to the right by k positions.

Input: `5 2`, `1 2 3 4 5` → Output: `4 5 1 2 3`
:::

```python
n, k = map(int, input().split())
a = list(map(int, input().split()))
k %= n
print(*(a[n - k:] + a[:n - k]))
```

Use `k % n` first: rotating 3 elements by 7 is the same as rotating by 1. This is a common hidden test case.

:::example Character frequency
Print each character followed by its count, in order of first appearance.

Input: `banana` → Output: `b1 a3 n2`
:::

```python
s = input().strip()
count = {}
for ch in s:
    count[ch] = count.get(ch, 0) + 1
print(" ".join(f"{ch}{c}" for ch, c in count.items()))
```

Python dictionaries keep insertion order, so the output follows the first appearance of each character.

:::example Sum of primes up to n
Print the sum of all prime numbers from 2 to n.

Input: `10` → Output: `17` (2 + 3 + 5 + 7); `1` → `0`
:::

```python
n = int(input())
is_prime = [True] * (n + 1)
total = 0
for i in range(2, n + 1):
    if is_prime[i]:
        total += i
        for j in range(i * i, n + 1, i):
            is_prime[j] = False
print(total)
```

The Sieve of Eratosthenes marks multiples of each prime, which is much faster than testing every number separately.

:::example Remove duplicates, keep order
Print the values with duplicates removed, keeping the first occurrence of each.

Input: `3 1 3 2 1` → Output: `3 1 2`
:::

```python
a = input().split()
seen = set()
out = []
for x in a:
    if x not in seen:
        seen.add(x)
        out.append(x)
print(*out)
```

A set gives fast "seen before?" checks, and the list keeps the original order. `set()` alone would lose the order.

:::example Decimal to binary
Print the binary form of a non-negative number without using built-in conversion.

Input: `13` → `1101`; `0` → `0`
:::

```python
n = int(input())
if n == 0:
    print(0)
else:
    bits = ""
    while n > 0:
        bits = str(n % 2) + bits
        n //= 2
    print(bits)
```

Repeatedly divide by 2 and put each remainder in front. Handle 0 separately, or the loop prints nothing.

:::tip
After the sample passes, test the edge cases yourself: one element, all values equal, zero and negative numbers. Hidden test cases usually include them.
:::

:::practice leetcode focus=basics
Practise easy problems in Coding Practice.
:::
