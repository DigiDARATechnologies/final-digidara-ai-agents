---
title: TCS NQT coding section
summary: How the coding round works, how to read input correctly, and seven TCS-style problems from easy to advanced with tested Python solutions.
takeaways:
- Read input exactly as described and print only the answer, with no extra text
- Solve the easier problem fully first: passing all test cases matters most
- Arrays, strings and simple maths cover most TCS coding problems
---
## How the coding round works

- **2 problems in about 90 minutes**, in the Advanced section.
- You choose a language: C, C++, Java and Python are commonly available.
- Your code is run against **hidden test cases**. Marks depend on how many pass.
- Input comes from **standard input** and output goes to **standard output**.

:::warning
Never print prompts like "Enter a number:". The checker compares your output character by character, so any extra text fails the test case even if the answer is right.
:::

## Reading input in Python

```python
n = int(input())                          # one number on a line
nums = list(map(int, input().split()))    # many numbers on one line
a, b = map(int, input().split())          # two numbers on one line
s = input().strip()                       # one line of text
```

## Reading input in Java and C++

If you code in Java or C++, practise these templates until you can type them without thinking.

```java
import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int[] a = new int[n];
        for (int i = 0; i < n; i++) a[i] = sc.nextInt();
        // solve and print with System.out.println(...)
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
    for (int i = 0; i < n; i++) cin >> a[i];
    // solve and print with cout << ... << "\n";
    return 0;
}
```

:::tip
In Java the class is usually named `Main` on online judges; check the editor's default before you start. To read a whole line of text in Java use `sc.nextLine()`, and in C++ use `getline(cin, s)`.
:::

The problems below are written in the TCS style for practice. They are not copied from any real paper. Every solution here has been run and tested.

## Easy problems

:::example Second largest element
Given n numbers, print the second largest **distinct** value. If it does not exist, print -1.

Input: `6` then `10 5 20 20 8 15` → Output: `15`
:::

```python
n = int(input())
nums = list(map(int, input().split()))
first = second = None
for x in nums:
    if first is None or x > first:
        first, second = x, first
    elif x != first and (second is None or x > second):
        second = x
print(second if second is not None else -1)
```

This exact question has been reported in TCS technical interviews too. Interviewers like this one-pass answer more than sorting, because it runs in O(n).

:::example Palindrome check
Read a line of text. Ignoring case, spaces and punctuation, print `Yes` if it is a palindrome, otherwise `No`.

Input: `A man, a plan, a canal: Panama` → Output: `Yes`
:::

```python
s = input().strip().lower()
clean = "".join(ch for ch in s if ch.isalnum())
print("Yes" if clean == clean[::-1] else "No")
```

:::example First n Fibonacci numbers
Print the first n Fibonacci numbers separated by spaces.

Input: `8` → Output: `0 1 1 2 3 5 8 13`
:::

```python
n = int(input())
a, b = 0, 1
out = []
for _ in range(n):
    out.append(a)
    a, b = b, a + b
print(*out)
```

## Medium problems

:::example Frequency of each element
Print each distinct number and how many times it appears, in the order it first appears.

Input: `7` then `4 2 4 5 2 4 9` → Output: lines `4 3`, `2 2`, `5 1`, `9 1`
:::

```python
n = int(input())
nums = list(map(int, input().split()))
count = {}
for x in nums:
    count[x] = count.get(x, 0) + 1
for x, c in count.items():
    print(x, c)
```

:::example Missing number
The numbers 1 to n are given with one missing (n − 1 numbers). Find the missing number.

Input: `5` then `1 2 4 5` → Output: `3`
:::

```python
n = int(input())
nums = list(map(int, input().split()))
print(n * (n + 1) // 2 - sum(nums))
```

The sum of 1 to n is n(n + 1)/2. Subtract what you have; the difference is the missing number.

:::example Rotate an array
Rotate an array of n numbers to the right by k steps.

Input: `5 2` then `1 2 3 4 5` → Output: `4 5 1 2 3`
:::

```python
n, k = map(int, input().split())
nums = list(map(int, input().split()))
k %= n
print(*(nums[-k:] + nums[:-k]))
```

`k %= n` handles k larger than n. When k is 0 the list stays unchanged.

## Advanced problem

:::example Maximum subarray sum
Find the largest sum of any contiguous part of the array (it may contain negative numbers).

Input: `9` then `-2 1 -3 4 -1 2 1 -5 4` → Output: `6` (from 4, −1, 2, 1)
:::

```python
n = int(input())
nums = list(map(int, input().split()))
best = current = nums[0]
for x in nums[1:]:
    current = max(x, current + x)
    best = max(best, current)
print(best)
```

This is **Kadane's algorithm**: at each step either extend the current run or start fresh from x. It works even when every number is negative.

## Checklist before you submit

:::remember
- Test with the sample input, then with edge cases: one element, all equal, negative numbers, zero.
- Print exactly the format asked: spaces, new lines, Yes/No capitalisation.
- Avoid nested loops over large inputs when a single pass works.
:::

:::practice leetcode focus=basics
Solve more array and string problems in Coding Practice.
:::
