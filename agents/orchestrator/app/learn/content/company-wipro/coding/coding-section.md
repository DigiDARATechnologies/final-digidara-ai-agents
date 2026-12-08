---
title: Wipro coding section
summary: How the two coding problems in the Wipro test work, how to read input in Python, Java and C++, and eight basic problems with tested solutions.
takeaways:
- The Wipro test has 2 coding problems in about 60 minutes, checked against hidden test cases
- Basic problems on patterns, numbers, strings and arrays are the most common
- Partial marks are given for test cases passed, so always submit working code
---
## How the coding section works

- **2 problems in about 60 minutes** (as reported for the Elite NLTH test). Usually one is easy and one is medium.
- You choose the language: C, C++, Java or Python are commonly offered.
- Your code runs against **hidden test cases**. Marks are given for each test case passed, so a partly working answer still scores.
- Solving **one problem fully and the other partly** is reported to be enough to clear the round for most candidates. Solving both well helps for Turbo.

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
        sc.nextLine();
        String s = sc.nextLine();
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
    string s;
    cin >> ws;
    getline(cin, s);
    return 0;
}
```

:::warning
Print **exactly** what the problem asks: no extra text such as "Answer:", and no extra spaces. A correct answer in the wrong format fails the test case.
:::

The problems below are written in the Wipro style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Star pyramid
Print a centred pyramid of `*` with n rows.

Input: `3` → Output: three rows `  *`, ` ***`, `*****`
:::

```python
n = int(input())
for i in range(1, n + 1):
    print(" " * (n - i) + "*" * (2 * i - 1))
```

Row i has n − i spaces and 2i − 1 stars. Pattern questions are very common in Wipro tests.

:::example Leap year
Print `Leap year` or `Not a leap year`.

Input: `2028` → `Leap year`; `1900` → `Not a leap year`; `2000` → `Leap year`
:::

```python
y = int(input())
leap = (y % 4 == 0 and y % 100 != 0) or y % 400 == 0
print("Leap year" if leap else "Not a leap year")
```

Divisible by 4 but not by 100, or divisible by 400. The years 1900 and 2000 are the classic hidden test cases.

:::example Digital root
Keep adding the digits of n until one digit remains. Print it.

Input: `9875` → Output: `2` (9 + 8 + 7 + 5 = 29 → 11 → 2)
:::

```python
n = int(input())
while n >= 10:
    n = sum(int(d) for d in str(n))
print(n)
```

Shortcut: for n > 0 the answer is 1 + (n − 1) % 9, which an interviewer may ask about.

:::example Digit frequency
Print each digit that appears in the number with its count, in increasing order of digit.

Input: `1223330` → Output: `0 1`, `1 1`, `2 2`, `3 3` (one per line)
:::

```python
s = input().strip()
for d in "0123456789":
    c = s.count(d)
    if c:
        print(d, c)
```

Reading the number as a string avoids division and keeps leading digits easy to count.

:::example Matrix multiplication
Read two matrices and print their product, or `Not possible` if the sizes do not match.

Input: `2 2`, `1 2`, `3 4`, `2 2`, `5 6`, `7 8` → Output: `19 22`, `43 50`
:::

```python
r1, c1 = map(int, input().split())
A = [list(map(int, input().split())) for _ in range(r1)]
r2, c2 = map(int, input().split())
B = [list(map(int, input().split())) for _ in range(r2)]
if c1 != r2:
    print("Not possible")
else:
    for i in range(r1):
        print(*[sum(A[i][k] * B[k][j] for k in range(c1)) for j in range(c2)])
```

An r1 × c1 matrix can multiply a r2 × c2 matrix only when c1 = r2. Always check this first; it is a hidden test case.

:::example Remove vowels
Remove all vowels (upper and lower case) from a sentence.

Input: `Wipro Elite` → Output: `Wpr lt`
:::

```python
s = input()
print("".join(ch for ch in s if ch.lower() not in "aeiou"))
```

Checking `ch.lower()` handles both cases with one condition.

:::example Same elements
Two arrays of size n are given. Print `Yes` if they contain the same elements with the same counts, in any order.

Input: `4`, `1 2 3 2`, `2 1 2 3` → Output: `Yes`
:::

```python
n = int(input())
a = list(map(int, input().split()))
b = list(map(int, input().split()))
print("Yes" if sorted(a) == sorted(b) else "No")
```

Sorting both and comparing is O(n log n). A counting dictionary does it in O(n).

:::example Second smallest
Print the second smallest distinct value, or -1 if there is none.

Input: `5`, `4 1 3 1 2` → Output: `2`; `3`, `7 7 7` → `-1`
:::

```python
n = int(input())
a = list(map(int, input().split()))
values = sorted(set(a))
print(values[1] if len(values) > 1 else -1)
```

Removing duplicates with `set` first is what makes `1 1` not count as the two smallest.

:::tip
Read the full problem twice, note the input format, then test your code with the sample **and** one edge case you make up (n = 1, all equal values, an empty result) before submitting.
:::

:::practice leetcode focus=basics
Practise easy array and string problems in Coding Practice.
:::
