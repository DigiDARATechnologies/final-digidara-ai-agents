---
title: Infosys coding basics
summary: How the SP/DSE coding test works, how to read input in Python, Java and C++, and eight easy-to-medium problems with tested solutions.
takeaways:
- The SP/DSE test has about 3 problems in 3 hours, scored on hidden test cases
- Fully solve the easy problem first; it usually decides the DSE interview
- Print exactly the required output and handle edge cases
---
## How the coding test works

- About **3 problems in 3 hours**: one easy, one medium, one hard (as reported).
- Your code runs against **hidden test cases**; marks depend on how many pass, so efficient code matters for the hard problem.
- Roughly one full solution is reported to lead to a **DSE** interview, and two or more to an **SP** interview.
- Input comes from standard input; print only the answer.

## Reading input

```python
n = int(input())
a = list(map(int, input().split()))
r, c = map(int, input().split())
grid = [list(map(int, input().split())) for _ in range(r)]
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
For large inputs, nested loops over n = 10⁵ elements (10¹⁰ steps) will time out. Look for a single pass, sorting, a hash map or binary search.
:::

The problems below are written in the Infosys style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Count set bits
Print the number of 1s in the binary form of n.

Input: `13` → Output: `3` (13 = 1101)
:::

```python
n = int(input())
count = 0
while n:
    n &= n - 1
    count += 1
print(count)
```

`n & (n - 1)` removes the lowest 1 bit, so the loop runs once per set bit. A favourite Infosys trick.

:::example Perfect number
A perfect number equals the sum of its proper divisors. Print `Yes` or `No`.

Input: `28` → Output: `Yes` (1 + 2 + 4 + 7 + 14 = 28)
:::

```python
n = int(input())
total = 1 if n > 1 else 0
d = 2
while d * d <= n:
    if n % d == 0:
        total += d
        if d != n // d:
            total += n // d
    d += 1
print("Yes" if total == n and n > 1 else "No")
```

Divisors come in pairs (d, n/d), so checking up to √n is enough.

:::example Diagonal difference
Print the absolute difference between the sums of the two diagonals of an n × n matrix.

Input: `3` then rows `11 2 4`, `4 5 6`, `10 8 -12` → Output: `15`
:::

```python
n = int(input())
m = [list(map(int, input().split())) for _ in range(n)]
primary = sum(m[i][i] for i in range(n))
secondary = sum(m[i][n - 1 - i] for i in range(n))
print(abs(primary - secondary))
```

:::example Majority element
Print the element that appears more than n/2 times, or -1 if none does.

Input: `7` then `2 2 1 1 2 2 3` → Output: `2`
:::

```python
n = int(input())
a = list(map(int, input().split()))
candidate, votes = None, 0
for x in a:
    if votes == 0:
        candidate = x
    votes += 1 if x == candidate else -1
print(candidate if a.count(candidate) > n // 2 else -1)
```

This is the **Boyer-Moore voting** method: O(n) time and O(1) space. The final count check confirms the candidate.

:::example Move zeros to the end
Move all zeros to the end while keeping the order of the other numbers.

Input: `6` then `0 1 0 3 12 0` → Output: `1 3 12 0 0 0`
:::

```python
n = int(input())
a = list(map(int, input().split()))
pos = 0
for x in a:
    if x != 0:
        a[pos] = x
        pos += 1
for i in range(pos, n):
    a[i] = 0
print(*a)
```

:::example Pangram check
Print `Yes` if the line contains every letter of the alphabet at least once.

Input: `The quick brown fox jumps over the lazy dog` → Output: `Yes`
:::

```python
s = input().lower()
print("Yes" if set("abcdefghijklmnopqrstuvwxyz") <= set(s) else "No")
```

:::example Longest common prefix
Print the longest prefix shared by all n words, or -1 if there is none.

Input: `3` then `flower`, `flow`, `flight` → Output: `fl`
:::

```python
n = int(input())
words = [input().strip() for _ in range(n)]
prefix = words[0]
for w in words[1:]:
    while not w.startswith(prefix):
        prefix = prefix[:-1]
print(prefix if prefix else -1)
```

:::example Maximum product of two numbers
Print the largest product of any two numbers in the array (numbers may be negative).

Input: `5` then `-10 -3 5 6 -2` → Output: `30`
:::

```python
n = int(input())
a = sorted(map(int, input().split()))
print(max(a[0] * a[1], a[-1] * a[-2]))
```

Two large negatives can give the biggest product, so compare the two smallest and the two largest.

:::practice leetcode focus=basics
Solve more easy and medium problems in Coding Practice.
:::
