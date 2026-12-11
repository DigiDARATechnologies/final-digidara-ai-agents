---
title: Tech Mahindra coding section
summary: How the coding questions in the Tech Mahindra technical round work, how to read input in Python, Java and C++, and eight basic problems with tested solutions.
takeaways:
- The technical round is reported to include 1 – 2 coding problems along with Automata Fix
- Basic number, string, array and matrix problems are the most common
- Hidden test cases check edge cases such as 0, 1 and repeated values
---
## How the coding part works

Reports differ by drive: some describe **1 coding problem** inside a technical test of about 65 minutes, others **2 problems in about 45 minutes** together with Automata Fix. Either way, the problems are mostly **easy to medium** and checked against **hidden test cases**.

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

The problems below are written in the Tech Mahindra style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Count primes up to n
Print how many prime numbers are less than or equal to n.

Input: `10` → `4` (2, 3, 5, 7); `100` → `25`
:::

```python
n = int(input())
if n < 2:
    print(0)
else:
    is_prime = [True] * (n + 1)
    is_prime[0] = is_prime[1] = False
    for i in range(2, int(n ** 0.5) + 1):
        if is_prime[i]:
            for j in range(i * i, n + 1, i):
                is_prime[j] = False
    print(sum(is_prime))
```

The **Sieve of Eratosthenes** crosses out multiples of each prime from its square. Much faster than testing each number.

:::example Sort 0s, 1s and 2s
Sort an array that contains only 0, 1 and 2, in one pass and without a sort function.

Input: `8`, `2 0 1 2 1 0 0 2` → Output: `0 0 0 1 1 2 2 2`
:::

```python
n = int(input())
a = list(map(int, input().split()))
lo, mid, hi = 0, 0, n - 1
while mid <= hi:
    if a[mid] == 0:
        a[lo], a[mid] = a[mid], a[lo]
        lo += 1
        mid += 1
    elif a[mid] == 1:
        mid += 1
    else:
        a[mid], a[hi] = a[hi], a[mid]
        hi -= 1
print(*a)
```

Three pointers (the Dutch national flag method): 0s go to the front, 2s to the back, 1s stay in the middle.

:::example Find duplicates
Print the values that appear more than once, in increasing order, or -1.

Input: `7`, `4 3 2 7 8 2 3` → Output: `2 3`
:::

```python
n = int(input())
a = list(map(int, input().split()))
seen, dup = set(), set()
for x in a:
    if x in seen:
        dup.add(x)
    seen.add(x)
print(*sorted(dup) if dup else [-1])
```

A set of seen values finds repeats in one pass. A second set makes each duplicate print only once.

:::example GCD and LCM
Print the GCD and LCM of two numbers.

Input: `12 18` → Output: `6 36`
:::

```python
a, b = map(int, input().split())
x, y = a, b
while y:
    x, y = y, x % y
print(x, a * b // x)
```

Euclid's algorithm for the GCD, then LCM = a × b / GCD.

:::example Capitalise each word
Make the first letter of each word upper case and the rest lower case.

Input: `tech mAHINDRA rise` → Output: `Tech Mahindra Rise`
:::

```python
words = input().split()
print(" ".join(w[0].upper() + w[1:].lower() for w in words))
```

Writing it yourself (instead of `title()`) shows you understand string slicing.

:::example Transpose a matrix
Print the transpose of an r × c matrix.

Input: `2 3`, `1 2 3`, `4 5 6` → Output: `1 4`, `2 5`, `3 6`
:::

```python
r, c = map(int, input().split())
m = [list(map(int, input().split())) for _ in range(r)]
for j in range(c):
    print(*[m[i][j] for i in range(r)])
```

Row j of the answer is column j of the input. The result is c × r.

:::example Decimal to binary
Convert a non-negative number to binary without built-in functions.

Input: `10` → `1010`; `0` → `0`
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

Keep dividing by 2 and put each remainder in front. Handle 0 separately, or the output is empty.

:::example Strong number
A strong number equals the sum of the factorials of its digits. Print `Yes` or `No`.

Input: `145` → `Yes` (1! + 4! + 5! = 1 + 24 + 120)
:::

```python
n = int(input())
fact = [1] * 10
for i in range(1, 10):
    fact[i] = fact[i - 1] * i
print("Yes" if sum(fact[int(d)] for d in str(n)) == n else "No")
```

Precompute the factorials of 0 – 9 once instead of recalculating them for each digit.

:::tip
Before submitting, test your code on the sample and on one edge case you make up. Most failed hidden test cases are edge cases.
:::

:::practice leetcode focus=basics
Practise easy problems in Coding Practice.
:::
