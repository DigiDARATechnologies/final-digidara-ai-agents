---
title: Capgemini technical interview questions
summary: The project, programming, OOP, data structures, DBMS, SQL, OS, networking and cloud questions candidates report from Capgemini interviews, with clear answers.
kind: qa
takeaways:
- Your project and your main programming language come first
- OOP, DBMS and SQL appear in almost every Capgemini technical interview
- You may be asked to write or trace a short program
---
These questions are reported by candidates from 2025 – 2026 Capgemini drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Explain your final-year project.
Cover four points in about two minutes: the **problem**, the **technology** and why you chose it, **your part** in the team, and **one challenge** you solved. Only name tools you actually used, because follow-up questions are common.

### Q [Easy] What is the difference between C and C++?
C is a procedural language. C++ adds **object-oriented** features such as classes, inheritance and polymorphism, plus function overloading, references and the Standard Template Library. Most C code also compiles as C++.

### Q [Easy] What is the difference between a compiler and an interpreter?
A **compiler** translates the whole program into machine code before running it (C, C++). An **interpreter** translates and runs it line by line (Python, JavaScript). Java compiles to bytecode, which the JVM then runs.

### Q [Medium] What are pointers? What is a null pointer?
A pointer stores the **address** of another variable. A **null pointer** points to nothing; using it causes a crash, so check pointers before using them. A **dangling pointer** points to memory that has already been freed.

### Q [Medium] What is the difference between call by value and call by reference?
In **call by value**, the function gets a copy, so changes do not affect the original. In **call by reference**, it gets the address (a pointer or reference), so changes affect the original variable.

### Q [Easy] Explain the four pillars of OOP.
**Encapsulation:** data is private and changed through methods. **Abstraction:** users see what an object does, not how. **Inheritance:** a class reuses another class's code. **Polymorphism:** one method name behaves differently for different objects, through overloading or overriding.

### Q [Medium] What is the difference between an abstract class and an interface in Java?
An **abstract class** can have fields, constructors and both abstract and normal methods; a class extends only one. An **interface** defines a contract that a class implements; a class can implement many. Interfaces can have default methods since Java 8.

### Q [Medium] What is exception handling? Name some common Java exceptions.
It handles run-time errors without crashing, using `try`, `catch`, `finally` and `throw`. Common exceptions: `NullPointerException`, `ArrayIndexOutOfBoundsException`, `ArithmeticException` (divide by zero) and `NumberFormatException`.

### Q [Medium] What is garbage collection?
Automatic memory management in languages like Java and Python: the runtime frees objects that nothing refers to any more. C and C++ have no garbage collector, so memory from `malloc` or `new` must be freed by the programmer.

### Q [Easy] Write a program to find the factorial of a number.
Start with `result = 1` and multiply by every number from 2 to n. In Python: `for i in range(2, n + 1): result *= i`. Mention that 0! = 1 and that recursion also works but can overflow the stack for large n.

### Q [Medium] Write a program to swap two numbers without a third variable.
`a = a + b; b = a - b; a = a - b;` or with XOR: `a = a ^ b; b = a ^ b; a = a ^ b;`. The XOR version cannot overflow; the addition version can, for very large numbers.

### Q [Medium] What is the difference between a stack and a queue? Give real uses.
A **stack** is last in, first out: undo in an editor, the browser back button, function calls. A **queue** is first in, first out: printer jobs, ticket booking, breadth-first search.

### Q [Medium] What is a linked list? What types are there?
A chain of nodes, each holding data and a pointer to the next node. **Singly** linked lists point forward only; **doubly** linked lists point both ways; **circular** lists connect the last node back to the first.

### Q [Medium] What is the time complexity of binary search, and why?
**O(log n)**, because each step halves the part of the array left to search. It only works on a sorted array.

### Q [Easy] What is the difference between DBMS and RDBMS?
A **DBMS** stores and manages data, possibly as files. An **RDBMS** stores data in related **tables** with keys and supports SQL, constraints and ACID transactions. Examples: MySQL, Oracle, PostgreSQL.

### Q [Medium] What is normalization? Why is it needed?
Organising tables to reduce duplicate data and avoid problems when inserting, updating or deleting. 1NF: single values in each cell; 2NF: no partial dependency on a composite key; 3NF: no dependency between non-key columns.

### Q [Medium] Write a query to find the highest salary in each department.
`SELECT dept_id, MAX(salary) AS highest FROM employees GROUP BY dept_id;` To also show the employee's name, join this result back to the employees table on dept_id and salary.

### Q [Medium] What is the difference between UNION and UNION ALL?
Both combine the results of two queries with the same columns. **UNION** removes duplicate rows; **UNION ALL** keeps them and is faster.

### Q [Medium] What is a view?
A saved query that behaves like a virtual table. It can simplify complex queries and hide columns that some users should not see. It does not usually store data itself.

### Q [Medium] What is the difference between a process and a thread?
A **process** is a running program with its own memory space. A **thread** runs inside a process and shares its memory with other threads, so it is lighter but needs synchronisation.

### Q [Medium] What are the conditions for deadlock?
Mutual exclusion, hold and wait, no preemption and circular wait. All four must hold at once; preventing any one of them prevents deadlock.

### Q [Easy] What is the difference between TCP and UDP?
**TCP** is connection-oriented and guarantees delivery and order (web pages, email). **UDP** is connectionless and faster but does not guarantee delivery (video calls, online games).

### Q [Easy] What is the OSI model?
A seven-layer model of network communication: physical, data link, network, transport, session, presentation and application. It helps to understand where protocols work: IP at the network layer, TCP at transport, HTTP at application.

### Q [Easy] What is cloud computing? Name the deployment models.
Using computing resources over the internet and paying for what you use. Deployment models: **public** (shared provider such as AWS or Azure), **private** (for one organisation), **hybrid** (a mix) and **community**.

### Q [Medium] What is Agile, and how is it different from Waterfall?
**Waterfall** completes each phase (requirements, design, coding, testing) before the next, so changes are costly. **Agile** delivers working software in short sprints and adapts to feedback, which suits changing requirements.

:::tip
If asked to write code, say your approach first, then write it neatly and test it with a small example. Explaining while you work shows how you think.
:::

:::practice mock-interview
Practise a Capgemini-style technical round in the Mock Interview Agent.
:::
