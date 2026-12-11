---
title: HCLTech output prediction
summary: Short C, Java and Python programs like those in the HCLTech technical section. Predict the output, then check the answer and the reason.
takeaways:
- Trace code line by line with a small table of variable values
- Watch for traps: integer division, a semicolon after a loop, switch fall-through, = in place of ==
- C and Python treat negative remainders differently
---
## How to trace code

Write each variable's value after every line. Do not guess from what the code "looks like" it should do. The programs below are written in the HCLTech style for practice; the Python answers were checked by running them, and the C and Java answers follow the language rules explained with each one.

## C programs

:::example Division and remainder
```c
int a = 10, b = 3;
printf("%d %d", a / b, a % b);
```

**Output: `3 1`.** Integer division drops the fraction.
:::

:::example Post-increment
```c
int i = 5;
printf("%d", i++ + 2);
```

**Output: `7`.** `i++` uses the old value 5, then increases i to 6.
:::

:::example Semicolon after a loop
```c
int i;
for (i = 0; i < 5; i++);
printf("%d", i);
```

**Output: `5`.** The `;` ends the loop with an empty body, so `printf` runs once after the loop finishes.
:::

:::example Assignment in a condition
```c
int x = 10;
if (x = 0)
    printf("A");
else
    printf("B");
```

**Output: `B`.** `x = 0` assigns 0, and 0 is false. The programmer probably meant `x == 0`.
:::

:::example Switch fall-through
```c
int n = 2;
switch (n) {
    case 1: printf("1");
    case 2: printf("2");
    case 3: printf("3"); break;
    default: printf("D");
}
```

**Output: `23`.** Without `break`, execution falls through from case 2 into case 3.
:::

:::example Static variable
```c
void count() {
    static int c = 0;
    c++;
    printf("%d ", c);
}
/* count() is called three times */
```

**Output: `1 2 3`.** A static variable is set to 0 only once and keeps its value between calls.
:::

:::example Size of a string
```c
char s[] = "HCL";
printf("%d", (int) sizeof(s));
```

**Output: `4`.** Three letters plus the hidden `'\0'` at the end.
:::

:::example Partly filled array
```c
int a[5] = {1, 2};
printf("%d", a[3]);
```

**Output: `0`.** When an array is partly initialised, the remaining elements are set to 0.
:::

:::example Pointer
```c
int a = 5;
int *p = &a;
*p = 8;
printf("%d", a);
```

**Output: `8`.** p points to a, so changing `*p` changes a.
:::

:::example Bit shift and logic
```c
printf("%d %d", 7 << 2, 5 > 3 && 2 > 4);
```

**Output: `28 0`.** Shifting left by 2 multiplies by 4. `2 > 4` is false, so the `&&` gives 0.
:::

:::example Digit sum
```c
int n = 1234, s = 0;
while (n) {
    s += n % 10;
    n /= 10;
}
printf("%d", s);
```

**Output: `10`.** 4 + 3 + 2 + 1.
:::

:::example Negative remainder
```c
printf("%d", -7 % 3);
```

**Output: `-1`.** In C (since C99), the remainder takes the sign of the left number. In Python, `-7 % 3` is `2`.
:::

## Java programs

:::example Increments together
```java
int x = 5;
System.out.println(x++ + ++x);
```

**Output: `12`.** Java evaluates left to right: `x++` gives 5 (x becomes 6), then `++x` makes x 7 and gives 7. 5 + 7 = 12.
:::

:::example Strings and numbers
```java
System.out.println(10 + 20 + "HCL" + 10 + 20);
```

**Output: `30HCL1020`.** Before the string, `+` adds numbers. After the string, `+` joins text.
:::

:::example Char arithmetic
```java
System.out.println('A' + 1);
System.out.println("" + 'A' + 1);
```

**Output: `66`, then `A1`.** `'A'` is 65 in arithmetic; once a string comes first, everything is joined as text.
:::

## Python programs

:::example Strings and lists
```python
print(3 * "ab")
print([1, 2, 3][::-1])
print("hcl".upper()[1:])
```

**Output:** `ababab`, `[3, 2, 1]`, `CL`.
:::

:::example Integer operators
```python
print(7 // 2, 7 % 2, 2 ** 3)
print(10 // 3 * 3 + 10 % 3)
```

**Output:** `3 1 8`, then `10`. `//` is floor division, `**` is power, and (a // b) × b + a % b always gives back a.
:::

:::example Shared list
```python
x = [1, 2]
y = x
y.append(3)
print(x)
```

**Output: `[1, 2, 3]`.** `y = x` does not copy the list; both names point to the same list. Use `x.copy()` for a real copy.
:::

:::example Set size
```python
print(len({1, 2, 2, 3}))
```

**Output: `3`.** A set keeps only unique values.
:::

:::example Recursion
```python
def f(n):
    return 1 if n <= 1 else n * f(n - 1)
print(f(5))
```

**Output: `120`.** It is 5 factorial: 5 × 4 × 3 × 2 × 1.
:::

:::tip
For loops, write a table with one row per iteration: the loop variable, each changing variable and any output. It takes 30 seconds and prevents most mistakes.
:::

:::practice leetcode focus=tracing
Strengthen your code-reading skills by solving problems in Coding Practice.
:::
