---
title: Wipro technical interview questions
summary: The project, programming, OOP, data structure, DBMS, SQL, OS, networking and cloud questions candidates report from Wipro Project Engineer and Turbo interviews, with clear answers.
kind: qa
takeaways:
- Expect your project and your test code first, then C/Java/Python basics, OOP and DBMS
- You may be asked to write a short program or SQL query on the spot
- Turbo interviews go deeper into data structures and complexity
---
These questions are reported by candidates from recent Wipro drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Explain your final-year project.
In about two minutes: the **problem** it solves, the **technologies** and why you chose them, **your role**, and **one difficulty** you overcame. Only mention tools you can answer questions on, because Wipro interviewers often ask about each one.

### Q [Medium] Explain the code you wrote in the online test.
Say what the problem asked, your approach, and its time complexity. If one test case failed, say what you think was missing (for example an edge case like n = 1). Honest analysis is valued more than a perfect score.

### Q [Easy] Which programming language are you most comfortable with, and why?
Choose one you really know. "Python, because its syntax is simple and it has strong libraries. I used it for my project's data processing." Expect follow-up questions in that language.

### Q [Easy] What is the difference between C and C++?
**C** is a procedural language. **C++** adds object-oriented features: classes, inheritance, polymorphism, function overloading and the Standard Template Library (STL). C++ also has references and exception handling.

### Q [Easy] What is a pointer in C?
A variable that stores the **memory address** of another variable. `int *p = &x;` makes p point to x, and `*p` reads or changes x. Pointers are used for arrays, dynamic memory and passing large data efficiently.

### Q [Medium] What is the difference between malloc and calloc?
Both allocate memory at run time. `malloc(n)` allocates n bytes and leaves them **uninitialised**. `calloc(count, size)` allocates count × size bytes and sets them to **zero**. Both must be released with `free()`.

### Q [Medium] What is the difference between call by value and call by reference?
In **call by value**, the function gets a copy, so changes do not affect the original. In **call by reference**, it gets the address (or a reference), so changes affect the original. Swapping two numbers works only by reference.

### Q [Easy] What are the four pillars of OOP?
**Encapsulation** (keeping data private behind methods), **abstraction** (showing only what is needed), **inheritance** (a class reusing another class's code) and **polymorphism** (one interface, many forms, such as method overriding).

### Q [Medium] What is the difference between method overloading and overriding?
**Overloading:** the same method name with different parameters in the same class, decided at compile time. **Overriding:** a child class gives its own version of a parent method with the same signature, decided at run time.

### Q [Medium] What is an abstract class? How is it different from an interface?
An **abstract class** cannot be instantiated and can have both abstract and normal methods and fields. An **interface** defines what a class must do; in Java a class can implement many interfaces but extend only one class.

### Q [Medium] Why is Java platform independent?
Java code compiles to **bytecode**, which runs on the **Java Virtual Machine (JVM)**. Every operating system has its own JVM, so the same bytecode runs everywhere: "write once, run anywhere".

### Q [Medium] What is the difference between JDK, JRE and JVM?
The **JVM** runs bytecode. The **JRE** is the JVM plus the libraries needed to run Java programs. The **JDK** is the JRE plus development tools such as the compiler (`javac`).

### Q [Medium] What is the difference between a list and a tuple in Python?
A **list** is mutable (you can change it) and uses square brackets. A **tuple** is immutable and uses round brackets. Tuples are slightly faster and can be dictionary keys.

### Q [Easy] What is the difference between an array and a linked list?
An **array** stores items next to each other, so index access is O(1), but inserting in the middle is O(n). A **linked list** stores nodes connected by pointers, so insertion is O(1) once you have the position, but access by index is O(n).

### Q [Easy] What is the difference between a stack and a queue?
A **stack** is last-in, first-out (LIFO), like a pile of plates: push and pop at the top. A **queue** is first-in, first-out (FIFO), like a ticket line. Stacks are used for undo and function calls; queues for scheduling and BFS.

### Q [Medium] What is binary search? What is its complexity?
On a **sorted** array, compare the target with the middle element and discard the half where it cannot be. Each step halves the search space, so it takes **O(log n)** time.

### Q [Medium] Which sorting algorithms do you know? Which is the fastest?
Bubble, selection and insertion sort are O(n²). Merge sort and heap sort are O(n log n) in every case; quick sort is O(n log n) on average and fastest in practice. For small or nearly sorted data, insertion sort is good.

### Q [Medium] Write a program to reverse a string without a built-in reverse function.
Swap characters from both ends moving inwards (two pointers), or build a new string by reading from the last character to the first. In Python: `"".join(s[i] for i in range(len(s) - 1, -1, -1))`.

### Q [Medium] Write a program to check whether a number is prime.
Return false for n < 2. Check divisors from 2 up to √n; if any divides n, it is not prime. Checking only up to √n makes it O(√n) instead of O(n).

### Q [Easy] What is a DBMS? What is an RDBMS?
A **DBMS** stores and manages data. An **RDBMS** stores data in **tables** with rows and columns and links tables using keys, for example MySQL, PostgreSQL and Oracle.

### Q [Medium] What is normalization?
Organising tables to remove duplicate data and update problems. **1NF:** single values in each cell. **2NF:** no column depends on only part of a composite key. **3NF:** no non-key column depends on another non-key column.

### Q [Medium] What is the difference between DELETE, TRUNCATE and DROP?
**DELETE** removes chosen rows (with WHERE) and can be rolled back. **TRUNCATE** removes all rows quickly and keeps the table. **DROP** removes the whole table, including its structure.

### Q [Medium] Write a query to find the second highest salary.
`SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary) FROM employees);` Another way: `SELECT DISTINCT salary FROM employees ORDER BY salary DESC LIMIT 1 OFFSET 1;`

### Q [Medium] What is the difference between WHERE and HAVING?
**WHERE** filters rows **before** grouping. **HAVING** filters groups **after** GROUP BY and can use aggregate functions such as `COUNT(*) > 5`.

### Q [Medium] What are joins? Name the types.
A join combines rows from two tables on a related column. **INNER** (only matches), **LEFT** (all of the left table), **RIGHT** (all of the right table), **FULL OUTER** (all rows from both) and **CROSS** (every combination).

### Q [Medium] What is the difference between a process and a thread?
A **process** is a running program with its own memory. A **thread** is a smaller unit inside a process that shares its memory. Threads switch faster but need care to avoid conflicts.

### Q [Medium] What is virtual memory?
A technique that lets the computer use part of the disk as extra RAM. Programs see a large address space; pages not in use are moved to disk and loaded back when needed (paging).

### Q [Easy] What are the layers of the OSI model?
From bottom to top: **Physical, Data Link, Network, Transport, Session, Presentation, Application**. A memory aid: "Please Do Not Throw Sausage Pizza Away".

### Q [Medium] What is the difference between TCP and UDP?
**TCP** is connection-based and reliable: it guarantees order and delivery (web pages, email). **UDP** is connectionless and faster but does not guarantee delivery (video calls, games, DNS).

### Q [Easy] What is cloud computing? Name the service models.
Using computing resources over the internet and paying for what you use. **IaaS** (servers and storage, like AWS EC2), **PaaS** (a platform to build apps, like Google App Engine) and **SaaS** (ready software, like Gmail).

### Q [Medium] What is Agile? What is a sprint?
**Agile** is a way of building software in small, frequent releases with regular feedback. A **sprint** is a fixed period, usually 1 – 4 weeks, in which the team completes a set of tasks and shows working software.

### Q [Medium] What do you know about AI and machine learning?
**AI** is making computers do tasks that need human intelligence. **Machine learning** is a part of AI where systems learn patterns from data instead of being given fixed rules, for example spam filters and recommendations. Mention any project or course you have done.

:::tip
If you do not know an answer, say so and explain how you would find out. Guessing confidently and being wrong hurts more than an honest "I am not sure, but I think..."
:::

:::practice mock-interview
Practise a Wipro technical round in the Mock Interview Agent.
:::

:::practice leetcode focus=oop
Practise the coding questions asked in interviews in Coding Practice.
:::
