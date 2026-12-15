---
title: Debugging and exception handling
summary: Types of errors, a step-by-step debugging method, common bugs (off-by-one, wrong comparisons, mutation), and try–except–finally handling in Python and Java.
agent_category: Technical Aptitude
agent_topic:
- Debugging Basics
- Exception Handling
takeaways:
- Syntax errors stop the program from running; runtime errors crash it; logic errors give wrong answers silently
- Debug by reproducing, isolating, inspecting values, fixing and re-testing
- finally always runs, whether or not an exception occurred
---
## Types of errors

| Type | When found | Example |
| --- | --- | --- |
| Syntax error | before running | missing colon or bracket |
| Runtime error (exception) | while running | division by zero, index out of range |
| Logic error | only by wrong output | using > instead of >= |

## A debugging method

1. **Reproduce** the bug with a small input.
2. **Isolate**: find the smallest piece of code that fails.
3. **Inspect**: print values or use a debugger with breakpoints.
4. **Fix** the cause, not the symptom.
5. **Re-test** the case and older cases (regression).

:::example Off-by-one
```python
def total(nums):
    s = 0
    for i in range(1, len(nums)):   # bug: skips nums[0]
        s += nums[i]
    return s
```
**Fix:** `range(len(nums))` or simply `sum(nums)`.
:::

:::example Comparing floats
`0.1 + 0.2 == 0.3` is **False** in most languages. Compare with a tolerance: `abs(a - b) < 1e-9`.
:::

## Exception handling

```python
def safe_divide(a, b):
    try:
        result = a / b
    except ZeroDivisionError:
        print("Cannot divide by zero")
        return None
    else:
        print("ok")          # runs only if no exception
        return result
    finally:
        print("done")        # always runs

safe_divide(6, 0)
```

**Output:**
```text
Cannot divide by zero
done
```

| Python | Java | Meaning |
| --- | --- | --- |
| try / except | try / catch | handle the error |
| raise | throw | signal an error |
| finally | finally | clean-up that always runs |
| custom class from Exception | class extends Exception | your own error type |

:::remember
In Java, **checked** exceptions (IOException) must be caught or declared with `throws`; **unchecked** exceptions (NullPointerException, ArithmeticException) need not be.
:::

## Practice

**Q1.** Which error type gives wrong output without crashing? **Answer: Logic error.**

**Q2.** Output of `safe_divide(6, 3)` above? **Answer: ok, then done** (and it returns 2.0).

**Q3.** Python exception for `[1, 2][5]`? **Answer: IndexError.**

:::practice leetcode
Practise debugging with the coding agent.
:::
