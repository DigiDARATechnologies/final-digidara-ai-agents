---
title: LTM programming MCQs
summary: The programming part of the LTM (LTIMindtree) computer science section: C, Java, Python, OOP and data structures, with fact tables, code output questions and explanations.
takeaways:
- Recent drives put strong emphasis on computer science MCQs
- Most questions test one fact or one line of code
- Know Java and Python basics well; they also come up in the interview
---
## What to expect

Recent reports say LTM drives include a **large computer science MCQ section**. This lesson covers programming; the next covers OS, DBMS, networks and cloud. The questions below are written in the LTM style for practice. Python outputs were checked by running the code; C and Java outputs follow the language rules explained with each answer.

## Languages: facts to know

| Fact | Answer |
| --- | --- |
| Default value of an `int` field in Java | 0 (local variables have no default) |
| Java: where objects are stored | Heap (local variables and calls on the stack) |
| Java `String` | Immutable |
| Python: `/` and `//` | True division (float) and floor division |
| Python: mutable types | list, dict, set |
| C: `++i` versus `i++` | Increment before use versus after use |
| Entry point of a C program | `main()` |

**Q1.** What does `print(type(3 / 2))` print in Python?

**Answer:** `<class 'float'>`. `/` always gives a float in Python 3.

**Q2.** What does this Java code print? `String s = "LTM"; s.concat("Ltd"); System.out.println(s);`

**Answer: `LTM`.** Strings are immutable; `concat` returns a new string, which is thrown away here.

**Q3.** What does this C code print? `int i = 3; printf("%d", ++i * 2);`

**Answer: 8.** `++i` makes i 4 before it is used.

**Q4.** Which Java keyword refers to the current object? (a) self (b) this (c) super

**Answer: (b) this.** (`super` refers to the parent class.)

**Q5.** Which of these is used to handle exceptions in Python? (a) try/catch (b) try/except (c) begin/rescue

**Answer: (b) try/except.**

**Q6.** What does `print("ab" * 2 + "c")` print in Python?

**Answer: `ababc`.** `*` repeats the string before `+` joins.

## OOP

| Concept | One-line meaning |
| --- | --- |
| Encapsulation | Keep data private and expose methods |
| Abstraction | Show what an object does, hide how |
| Inheritance | Reuse a parent class's code |
| Polymorphism | One name, many behaviours (overloading, overriding) |
| Constructor | Runs when an object is created; no return type |
| Interface | A contract of methods a class promises to implement |

**Q7.** Which OOP feature is shown when a `Dog` class and a `Cat` class both define `speak()` differently, and the right one runs at run time?

**Answer:** **Polymorphism** (method overriding).

**Q8.** Can a Java class extend two classes?

**Answer: No.** Java supports single inheritance of classes, but a class can implement many interfaces.

**Q9.** Which access modifier allows access within the same package and by subclasses? (a) private (b) protected (c) default

**Answer: (b) protected.**

## Data structures

| Structure | Key fact |
| --- | --- |
| Array | O(1) access by index |
| Linked list | O(1) insert at a known position; O(n) search |
| Stack | LIFO; used for undo, recursion, bracket matching |
| Queue | FIFO; used for scheduling and BFS |
| Hash table | O(1) average lookup |
| Binary search tree | O(log n) search when balanced |
| Heap | Fast access to the smallest or largest item |

**Q10.** Which traversal of a binary search tree gives the values in sorted order? (a) preorder (b) inorder (c) postorder

**Answer: (b) inorder.**

**Q11.** What is the time complexity of binary search? (a) O(n) (b) O(log n) (c) O(n log n)

**Answer: (b) O(log n).**

**Q12.** Which data structure is best for implementing a priority queue? (a) stack (b) heap (c) linked list

**Answer: (b) heap.**

**Q13.** What is the worst-case time complexity of bubble sort?

**Answer: O(n²).**

**Q14.** Which sorting algorithm uses divide and conquer and always runs in O(n log n)? (a) quick sort (b) merge sort (c) insertion sort

**Answer: (b) merge sort.** Quick sort is O(n²) in the worst case.

:::tip
For code output questions, write the value of each variable after every line. It takes a few seconds and prevents most careless mistakes.
:::

:::practice mock-interview
These topics also come up in the technical interview. Practise them in the Mock Interview Agent.
:::
