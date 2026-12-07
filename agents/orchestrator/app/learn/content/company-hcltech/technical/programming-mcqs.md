---
title: HCLTech programming MCQs
summary: The C, data structure and OOP multiple-choice questions of the HCLTech technical section, with short explanations.
takeaways:
- The technical section is 15 questions in 15 minutes in the common pattern
- C basics, data structures and OOP make up most of it
- Many questions test one fact; learn the facts in the tables
---
## What the technical section covers

In the common pattern, the HCLTech test has a **technical MCQ section of about 15 questions in 15 minutes** (some drives have about 30). It covers programming (this lesson), CS fundamentals (next lesson) and code output questions (the **Output prediction** lesson). The questions below are written in the HCLTech style for practice.

## C language

| Fact | Answer |
| --- | --- |
| Size of `char` | 1 byte |
| `&x` | The address of x |
| `*p` | The value p points to |
| Header for `printf` | `stdio.h` |
| Return type of `main` | `int` |
| Loop that always runs at least once | `do-while` |
| String end marker | `'\0'` (null character) |

**Q1.** Which is **not** a C data type? (a) int (b) float (c) real (d) char

**Answer: (c) real.**

**Q2.** Which operator has the highest precedence? (a) + (b) * (c) () (d) =

**Answer: (c) ()**. Brackets are evaluated first; assignment is among the lowest.

**Q3.** A function that calls itself is called: (a) inline (b) recursive (c) static (d) virtual

**Answer: (b) recursive.**

**Q4.** Which storage class keeps a local variable's value between function calls? (a) auto (b) register (c) static (d) extern

**Answer: (c) static.**

**Q5.** Which function allocates memory and sets it to zero? (a) malloc (b) calloc (c) realloc (d) free

**Answer: (b) calloc.**

## Data structures and algorithms

| Fact | Answer |
| --- | --- |
| Stack order | LIFO (last in, first out) |
| Queue order | FIFO (first in, first out) |
| Structure used in BFS / DFS | Queue / stack |
| Binary search (worst case) | O(log n), needs a sorted array |
| Quick sort (worst case) | O(n²); average O(n log n) |
| Merge sort | O(n log n) always; stable |
| Edges in a tree with n nodes | n − 1 |
| Inorder traversal of a BST | Sorted order |
| Maximum nodes in a binary tree with h levels | 2ʰ − 1 |

**Q6.** Which data structure is used to check balanced brackets? (a) queue (b) stack (c) tree (d) graph

**Answer: (b) stack.**

**Q7.** What is the postfix form of A + B * C?

**Answer: A B C * +.** Multiplication happens first, so B C * is formed before adding A.

**Q8.** Which sorting algorithm is stable? (a) quick sort (b) heap sort (c) merge sort (d) selection sort

**Answer: (c) merge sort.** Stable means equal items keep their original order.

**Q9.** Which is best for frequent insertions and deletions in the middle? (a) array (b) linked list (c) stack (d) queue

**Answer: (b) linked list.**

**Q10.** A complete binary tree has 4 levels. What is the maximum number of nodes?

**Answer: 15** (2⁴ − 1).

**Q11.** Which data structure gives O(1) average lookup by key? (a) array (b) linked list (c) hash table (d) BST

**Answer: (c) hash table.**

## OOP, Java and Python

| Fact | Answer |
| --- | --- |
| Run-time polymorphism | Method overriding |
| Compile-time polymorphism | Method overloading |
| Class that cannot be instantiated | Abstract class |
| Java keyword to inherit a class | `extends` (`implements` for interfaces) |
| Multiple inheritance of classes | Allowed in C++, not in Java |
| `final` in Java | A variable cannot change, a method cannot be overridden, a class cannot be extended |
| Immutable Python types | `int`, `str`, `tuple` |

**Q12.** Which is **not** a pillar of OOP? (a) encapsulation (b) inheritance (c) compilation (d) polymorphism

**Answer: (c) compilation.**

**Q13.** Does a constructor have a return type?

**Answer: No.** It has no return type, not even `void`.

**Q14.** Which is **not** a primitive type in Java? (a) int (b) boolean (c) String (d) char

**Answer: (c) String.** It is a class.

**Q15.** Wrapping data and methods into one unit and hiding the data is called: (a) abstraction (b) encapsulation (c) inheritance (d) overloading

**Answer: (b) encapsulation.**

**Q16.** Which Python type is ordered and immutable? (a) list (b) set (c) tuple (d) dict

**Answer: (c) tuple.**

:::tip
Make a one-page sheet of the fact tables in this lesson and the next one. Reading it every day for two weeks is enough to score well in this section.
:::

:::practice mock-interview
These topics also come up in the technical interview. Practise them in the Mock Interview Agent.
:::
