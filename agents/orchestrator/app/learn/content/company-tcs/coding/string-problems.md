---
title: String problems for TCS coding
summary: Eight common string problems from TCS-style coding rounds, with tested Python solutions and the idea behind each.
takeaways:
- Most string problems need one pass and a dictionary or set
- Python's split, join, slicing and swapcase save a lot of time
- Always check empty input, single characters and mixed case
---
String questions are among the most common in TCS coding rounds and are also asked in technical interviews. Learn the idea behind each one, not just the code.

The problems below are written in the TCS style for practice. They are not copied from any real paper. Every solution has been run against sample and edge-case inputs.

:::example Reverse the words of a sentence
Print the words of a sentence in reverse order.

Input: `I love coding in Python` → Output: `Python in coding love I`
:::

```python
s = input().split()
print(" ".join(reversed(s)))
```

:::example Count vowels and consonants
Count the vowels and consonants in a line (ignore spaces, digits and symbols).

Input: `Hello World` → Output: `3 7`
:::

```python
s = input().lower()
vowels = sum(1 for ch in s if ch in "aeiou")
consonants = sum(1 for ch in s if ch.isalpha() and ch not in "aeiou")
print(vowels, consonants)
```

:::example First non-repeating character
Print the first character that appears only once. If there is none, print -1.

Input: `swiss` → Output: `w`
:::

```python
s = input().strip()
count = {}
for ch in s:
    count[ch] = count.get(ch, 0) + 1
answer = next((ch for ch in s if count[ch] == 1), "-1")
print(answer)
```

Count every character first, then scan the string again in order. Two passes, O(n).

:::example Anagram check
Two lines are given. Print `Yes` if they are anagrams (same letters, ignoring case and spaces), otherwise `No`.

Input: `Listen` and `Silent` → Output: `Yes`
:::

```python
a = input().strip().lower().replace(" ", "")
b = input().strip().lower().replace(" ", "")
print("Yes" if sorted(a) == sorted(b) else "No")
```

:::example Remove duplicate characters
Remove repeated characters, keeping the first occurrence of each, in order.

Input: `programming` → Output: `progamin`
:::

```python
s = input().strip()
seen = set()
out = []
for ch in s:
    if ch not in seen:
        seen.add(ch)
        out.append(ch)
print("".join(out))
```

:::example Toggle case
Change every uppercase letter to lowercase and every lowercase letter to uppercase.

Input: `TcS NqT` → Output: `tCs nQt`
:::

```python
print(input().swapcase())
```

In an interview, also be ready to do it without `swapcase()`: check each character with `isupper()` and convert it.

:::example String compression
Replace every run of the same character with the character and the run length.

Input: `aaabbc` → Output: `a3b2c1`
:::

```python
s = input().strip()
out = []
i = 0
while i < len(s):
    j = i
    while j < len(s) and s[j] == s[i]:
        j += 1
    out.append(s[i] + str(j - i))
    i = j
print("".join(out))
```

:::example Word count and longest word
Print the number of words, then the longest word (the first one if there is a tie).

Input: `TCS hires many freshers every year` → Output: `6` then `freshers`
:::

```python
words = input().split()
print(len(words))
print(max(words, key=len))
```

:::remember
Edge cases to test for every string problem: an empty line, one character, all characters the same, uppercase and lowercase mixed, and extra spaces between words.
:::

:::practice leetcode focus=strings
Solve more string problems in Coding Practice.
:::
