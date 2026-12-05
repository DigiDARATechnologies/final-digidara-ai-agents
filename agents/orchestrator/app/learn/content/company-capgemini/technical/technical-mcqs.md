---
title: Capgemini technical MCQs
summary: The computer science questions reported in the Capgemini technical test, covering C, OOP, data structures, DBMS and SQL, operating systems, networking, cloud and software engineering, with short notes and practice questions.
takeaways:
- Besides pseudocode, the technical test covers core computer science basics
- Most questions test one definition or one property; short revision notes go a long way
- Data structure complexities and SQL commands are among the most common questions
---
## What to expect

Capgemini's process now commonly starts with a **technical test** (reported on the Superset platform in recent drives). Alongside pseudocode, it includes multiple-choice questions on **computer science fundamentals**. A minimum score of about **60%** is reported for this test, so do not skip any topic. The questions below are written in the Capgemini style for practice.

## C programming

| Topic | What to remember |
| --- | --- |
| Data type sizes (typical 64-bit systems) | `char` 1 byte, `int` 4, `float` 4, `double` 8 |
| Storage classes | `auto`, `register`, `static` (keeps its value between calls), `extern` (declared elsewhere) |
| Pointers | `&x` is the address of x; `*p` is the value at address p |
| Arrays | Indexes start at 0; an array name acts as a pointer to its first element |
| Strings | End with `'\0'`; `strlen` does not count it |

**Q1.** What does a `static` local variable do in C?

**Answer:** It keeps its value between function calls and is initialised only once (to 0 if no value is given).

**Q2.** If `int a[5] = {1, 2, 3, 4, 5};` and `int *p = a;`, what is `*(p + 2)`?

**Answer: 3.** `p + 2` points to `a[2]`.

**Q3.** How many bytes does the string `"Cap"` take in memory?

**Answer: 4.** Three characters plus the ending `'\0'`.

## Object-oriented programming

**Q4.** Which OOP feature lets a subclass provide its own version of a parent's method?

**Answer: Method overriding** (run-time polymorphism).

**Q5.** Which feature hides internal data and allows access only through methods?

**Answer: Encapsulation.**

**Q6.** Can a constructor be inherited?

**Answer: No.** A subclass can call the parent constructor (for example with `super()` in Java), but constructors are not inherited.

**Q7.** Which type of inheritance does Java not support with classes?

**Answer: Multiple inheritance.** A Java class can extend only one class, but it can implement many interfaces.

## Data structures

| Structure | Access | Search | Insert / delete | Key idea |
| --- | --- | --- | --- | --- |
| Array | O(1) | O(n) | O(n) | Contiguous memory |
| Linked list | O(n) | O(n) | O(1) at a known node | Nodes with pointers |
| Stack | Top only | O(n) | O(1) push/pop | Last in, first out |
| Queue | Front only | O(n) | O(1) enqueue/dequeue | First in, first out |
| Hash table | — | O(1) average | O(1) average | Key → bucket |
| Binary search tree (balanced) | — | O(log n) | O(log n) | Left < node < right |

**Q8.** Which data structure is used for function calls and recursion?

**Answer: Stack.**

**Q9.** Which traversal of a binary search tree gives the values in sorted order?

**Answer: In-order** (left, node, right).

**Q10.** What is the worst-case time complexity of quick sort, and when does it happen?

**Answer: O(n²)**, when the pivot is always the smallest or largest element (for example, an already sorted array with the first element as pivot). Its average is O(n log n).

**Q11.** Binary search needs what condition on the array?

**Answer:** The array must be **sorted**.

**Q12.** Which data structure is used for breadth-first search?

**Answer: Queue.** Depth-first search uses a stack (or recursion).

## DBMS and SQL

| Command type | Commands |
| --- | --- |
| DDL (structure) | CREATE, ALTER, DROP, TRUNCATE |
| DML (data) | INSERT, UPDATE, DELETE, SELECT |
| DCL (access) | GRANT, REVOKE |
| TCL (transactions) | COMMIT, ROLLBACK, SAVEPOINT |

**Q13.** Which key uniquely identifies a row and cannot be NULL?

**Answer: Primary key.**

**Q14.** Which normal form removes partial dependency on a composite key?

**Answer: 2NF.**

**Q15.** Which clause filters groups after GROUP BY?

**Answer: HAVING.**

**Q16.** Which ACID property means a transaction happens completely or not at all?

**Answer: Atomicity.**

**Q17.** Which join returns all rows from the left table, with NULLs where the right table has no match?

**Answer: LEFT (OUTER) JOIN.**

## Operating systems

**Q18.** What is a deadlock?

**Answer:** Two or more processes waiting forever for resources held by each other.

**Q19.** Which scheduling algorithm can cause starvation of long jobs?

**Answer: Shortest Job First (SJF).** Short jobs keep arriving and the long job keeps waiting.

**Q20.** What is thrashing?

**Answer:** When the system spends most of its time swapping pages between memory and disk instead of doing useful work.

**Q21.** What is the difference between paging and segmentation?

**Answer:** Paging divides memory into **fixed-size** blocks; segmentation divides it into **variable-size** logical parts such as code, data and stack.

## Computer networks

| Layer (OSI) | Example |
| --- | --- |
| 7 Application | HTTP, FTP, SMTP, DNS |
| 4 Transport | TCP, UDP |
| 3 Network | IP, routers |
| 2 Data link | MAC addresses, switches |
| 1 Physical | Cables, signals |

**Q22.** Which protocol translates a domain name into an IP address?

**Answer: DNS.**

**Q23.** Which is connection-oriented, TCP or UDP?

**Answer: TCP.** It guarantees delivery and order; UDP is faster but does not.

**Q24.** At which OSI layer does a router work?

**Answer: Network layer (layer 3).**

**Q25.** What are the default ports for HTTP and HTTPS?

**Answer: 80 and 443.**

## Cloud and software engineering

**Q26.** Which cloud model gives you ready-to-use software over the internet, such as email?

**Answer: SaaS** (Software as a Service). IaaS gives virtual machines; PaaS gives a platform to run your code.

**Q27.** In Agile Scrum, what is a sprint?

**Answer:** A short, fixed period (often 1 – 4 weeks) in which the team builds and delivers a working piece of the product.

**Q28.** What is the difference between black-box and white-box testing?

**Answer:** **Black-box** testing checks behaviour without looking at the code; **white-box** testing uses knowledge of the code, such as testing every branch.

**Q29.** Which SDLC model completes each phase fully before starting the next?

**Answer: Waterfall model.**

**Q30.** What does version control (for example Git) let a team do?

**Answer:** Track every change, work in parallel on branches, review changes and go back to earlier versions.

:::tip
Make a one-page sheet of the tables in this lesson and read it every day in the week before the test. Many questions are a direct recall of one row.
:::

:::practice mock-interview
These topics also come up in the technical interview: practise them in the Mock Interview Agent.
:::
