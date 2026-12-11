---
title: LTM coding section
summary: How coding is tested in LTM (LTIMindtree) drives, how to read input in Python, Java and C++, and eight basic problems with tested solutions.
takeaways:
- Some drives include 2 coding problems; others test coding only in the interview
- Basic number, string, array and matrix problems are the most common
- Interviewers often ask you to write a short program on the spot
---
## How coding is tested

Reports about coding in LTM (formerly LTIMindtree) drives disagree:

- Some drives include **about 2 coding problems** in the online test, and recent reports mention AI-assisted evaluation of the code.
- Other recent drives have **no coding section** and focus on computer science MCQs instead.
- In almost every drive, the **technical interview** includes simple programming questions.

So prepare the basics below whichever pattern your drive uses.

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

The problems below are written in the LTM style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Even and odd digits
Print the number of even digits and odd digits in n.

Input: `123456` → Output: `3 3`; `0` → `1 0`
:::

```python
n = input().strip().lstrip("-")
even = sum(1 for d in n if int(d) % 2 == 0)
print(even, len(n) - even)
```

0 is an even digit. Removing a leading minus sign handles negative input.

:::example Reverse each word
Reverse every word but keep the words in the same order.

Input: `hello world` → Output: `olleh dlrow`
:::

```python
words = input().split()
print(" ".join(w[::-1] for w in words))
```

Compare with reversing the word **order**, a different question. Read carefully which one is asked.

:::example Sum of primes in an array
Print the sum of the prime numbers in the array.

Input: `6`, `1 2 3 4 5 9` → Output: `10` (2 + 3 + 5)
:::

```python
def is_prime(x):
    if x < 2:
        return False
    d = 2
    while d * d <= x:
        if x % d == 0:
            return False
        d += 1
    return True

n = int(input())
a = list(map(int, input().split()))
print(sum(x for x in a if is_prime(x)))
```

0 and 1 are not prime; that is the edge case most solutions miss.

:::example Rotation of a string
Print `Yes` if the second string is a rotation of the first.

Input: `abcd` and `cdab` → `Yes`; `abcd` and `acbd` → `No`
:::

```python
a = input().strip()
b = input().strip()
print("Yes" if len(a) == len(b) and b in a + a else "No")
```

Every rotation of a appears inside a + a. Check the lengths first, or `ab` would match `abab`.

:::example Remove duplicates, keep order
Print the array with repeated values removed, keeping the first occurrence of each.

Input: `7`, `4 2 4 1 2 5 1` → Output: `4 2 1 5`
:::

```python
n = int(input())
a = list(map(int, input().split()))
seen = set()
out = []
for x in a:
    if x not in seen:
        seen.add(x)
        out.append(x)
print(*out)
```

A set gives O(1) checks; the list keeps the order. `sorted(set(a))` would lose the original order.

:::example Neon number
A neon number equals the sum of the digits of its square. Print `Yes` or `No`.

Input: `9` → `Yes` (81 → 8 + 1 = 9); `12` → `No`
:::

```python
n = int(input())
print("Yes" if sum(int(d) for d in str(n * n)) == n else "No")
```

0, 1 and 9 are the only neon numbers, a nice fact to mention in an interview.

:::example Frequency in order of appearance
Print each distinct value with its count, in the order the values first appear.

Input: `6`, `5 3 5 2 3 5` → Output: `5 3`, `3 2`, `2 1`
:::

```python
n = int(input())
a = list(map(int, input().split()))
count = {}
for x in a:
    count[x] = count.get(x, 0) + 1
for x, c in count.items():
    print(x, c)
```

Python dictionaries keep insertion order. In Java, use a `LinkedHashMap` for the same effect.

:::example Row with the largest sum
Print the 1-based index of the row with the largest sum, and the sum.

Input: `3 3` then `1 2 3`, `7 1 1`, `2 2 2` → Output: `2 9`
:::

```python
r, c = map(int, input().split())
m = [list(map(int, input().split())) for _ in range(r)]
sums = [sum(row) for row in m]
print(sums.index(max(sums)) + 1, max(sums))
```

`index` returns the first row if two rows tie, which is the usual rule.

:::tip
When asked to write code in an interview, say your approach in one sentence first, write it neatly, and then trace it with the sample input aloud.
:::

:::practice leetcode focus=basics
Practise easy problems in Coding Practice.
:::
