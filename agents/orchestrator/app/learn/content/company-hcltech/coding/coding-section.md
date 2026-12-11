---
title: HCLTech coding section
summary: When HCLTech drives include coding, how the problems are checked, how to read input in Python, Java and C++, and eight basic problems with tested solutions.
takeaways:
- Some HCLTech drives add 2 coding problems in about 20 – 30 minutes; others test coding only in the interview
- The problems are basic: numbers, strings and arrays
- Partial marks are reported for test cases passed, so always submit working code
---
## When you will see coding

HCLTech's online test is reported in two forms:

- **Four sections only** (quantitative, logical, verbal, technical MCQs). Then coding is tested in the **technical interview**, where you may write a short program on paper or in a shared editor.
- **With a coding section**: about **2 problems in 20 – 30 minutes**, checked against hidden test cases.

Either way, the eight problems below are the level you need. Practise writing them without help.

## Reading input

```python
n = int(input())
a = list(map(int, input().split()))
s = input().strip()
```

```java
import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int[] a = new int[n];
        for (int i = 0; i < n; i++) a[i] = sc.nextInt();
    }
}
```

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    vector<int> a(n);
    for (auto &x : a) cin >> x;
    return 0;
}
```

:::warning
With only 10 – 15 minutes per problem, do not over-think. Write the simplest correct solution first, test it on the sample, then submit.
:::

The problems below are written in the HCLTech style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Armstrong number
A number is an Armstrong number if the sum of its digits, each raised to the number of digits, equals the number. Print `Yes` or `No`.

Input: `153` → `Yes` (1³ + 5³ + 3³); `9474` → `Yes`; `123` → `No`
:::

```python
n = input().strip()
k = len(n)
print("Yes" if sum(int(d) ** k for d in n) == int(n) else "No")
```

The power is the **number of digits**, not always 3. That is why 9474 (four digits) is the hidden test case.

:::example Reverse the words
Print the words of a sentence in reverse order, separated by single spaces.

Input: `HCLTech hires freshers` → Output: `freshers hires HCLTech`
:::

```python
words = input().split()
print(" ".join(reversed(words)))
```

`split()` without arguments also removes extra spaces, which handles messy input.

:::example Count character types
Print the number of vowels, consonants, digits and spaces in a line.

Input: `HCL Tech 2026` → Output: `1 6 4 2`
:::

```python
s = input()
vowels = consonants = digits = spaces = 0
for ch in s:
    if ch.isalpha():
        if ch.lower() in "aeiou":
            vowels += 1
        else:
            consonants += 1
    elif ch.isdigit():
        digits += 1
    elif ch == " ":
        spaces += 1
print(vowels, consonants, digits, spaces)
```

Check `isalpha()` first, so digits and symbols are never counted as consonants. Only `e` is a vowel here.

:::example Fibonacci series
Print the first n terms of the Fibonacci series, starting from 0.

Input: `7` → Output: `0 1 1 2 3 5 8`
:::

```python
n = int(input())
a, b = 0, 1
terms = []
for _ in range(n):
    terms.append(a)
    a, b = b, a + b
print(*terms)
```

Two variables are enough; you do not need an array or recursion. Recursion without memoisation is O(2ⁿ).

:::example Sum without the largest and smallest
Print the sum of the array after removing one smallest and one largest element.

Input: `5`, `4 9 1 7 3` → Output: `14` (4 + 7 + 3)
:::

```python
n = int(input())
a = list(map(int, input().split()))
print(sum(a) - min(a) - max(a))
```

Subtracting `min` and `max` from the sum removes exactly one of each, even when values repeat.

:::example Toggle case
Change upper-case letters to lower case and lower-case letters to upper case.

Input: `HcL tEcH 1` → Output: `hCl TeCh 1`
:::

```python
s = input()
print("".join(ch.lower() if ch.isupper() else ch.upper() for ch in s))
```

Python also has `s.swapcase()`, but interviewers often ask you to write the logic yourself.

:::example Rotate an array left
Rotate the array left by k positions.

Input: `5 2`, `1 2 3 4 5` → Output: `3 4 5 1 2`
:::

```python
n, k = map(int, input().split())
a = list(map(int, input().split()))
k %= n
print(*(a[k:] + a[:k]))
```

`k %= n` handles k larger than n: rotating 3 elements by 7 is the same as by 1.

:::example Binary to decimal
Convert a binary string to its decimal value.

Input: `1011` → Output: `11`
:::

```python
b = input().strip()
value = 0
for bit in b:
    value = value * 2 + int(bit)
print(value)
```

Reading left to right, double the value and add the bit. The same idea converts from any base.

:::tip
Before submitting, test one edge case of your own: a single element, a zero, or all equal values. Hidden test cases almost always include one.
:::

:::practice leetcode focus=basics
Practise easy problems in Coding Practice.
:::
