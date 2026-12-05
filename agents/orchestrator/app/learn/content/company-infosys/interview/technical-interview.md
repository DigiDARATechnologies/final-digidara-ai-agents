---
title: Infosys technical interview questions
summary: The project, OOP, Java, Python, C, DBMS, SQL, OS and networking questions candidates report from Infosys Systems Engineer interviews, with clear answers.
kind: qa
takeaways:
- Expect your project first, then OOP and DBMS: these appear in almost every Infosys interview
- You may be asked to write a small program on paper or in a shared editor
- Short, correct answers with an example beat long memorised paragraphs
---
These questions are reported by candidates from 2025 – 2026 Infosys drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Explain your final-year project.
Cover four points in about two minutes: the **problem**, the **technology** and why you chose it, **your part** in the team, and **one challenge** you solved. Infosys interviewers often ask follow-ups on every tool you mention, so only name what you used.

### Q [Easy] What is OOP and why is it useful?
Object-oriented programming organises code around **objects** that hold data and behaviour together. It makes large programs easier to understand, reuse and change, because related code lives in one class and can be extended without rewriting it.

### Q [Easy] Explain the four pillars of OOP with an example.
Take a `BankAccount` class. **Encapsulation:** the balance is private and changed only through `deposit()` and `withdraw()`. **Abstraction:** users call `withdraw()` without knowing how it updates records. **Inheritance:** `SavingsAccount` extends `BankAccount` and reuses its code. **Polymorphism:** `calculateInterest()` behaves differently for savings and current accounts.

### Q [Easy] What is the difference between a class and an object?
A **class** is a blueprint that defines data and methods. An **object** is a real instance created from it, with its own values. `Car` is a class; `myCar = new Car()` is an object.

### Q [Medium] What is a constructor? Can it be overloaded?
A constructor is a special method that runs when an object is created, used to set initial values. It has the class's name and no return type. Yes, it can be overloaded: several constructors with different parameters.

### Q [Medium] What is autoboxing in Java?
The automatic conversion between a primitive and its wrapper class: `int` to `Integer` (autoboxing) and back (unboxing). It lets you put primitives in collections, for example `list.add(5)` on a `List<Integer>`.

### Q [Medium] How does HashMap store data in Java?
It uses an array of buckets. The key's `hashCode()` picks the bucket, and `equals()` finds the right key inside it when several keys share a bucket. Average put and get are O(1). Since Java 8, a very crowded bucket is turned into a balanced tree to keep lookups fast.

### Q [Medium] What is the difference between String, StringBuilder and StringBuffer?
`String` is immutable; every change creates a new object. `StringBuilder` is mutable and fast, but not thread-safe. `StringBuffer` is mutable and thread-safe (synchronised), so it is a little slower. Use `StringBuilder` when building text in a loop.

### Q [Medium] What is exception handling?
A way to deal with run-time errors without crashing. Risky code goes in `try`, the handling code in `catch`, and clean-up in `finally`, which always runs. You can also create your own exception classes for business errors.

### Q [Easy] What are the main data types in Python?
Numbers (`int`, `float`), `str`, `bool`, and collections: `list` (ordered, mutable), `tuple` (ordered, immutable), `set` (unique items) and `dict` (key-value pairs).

### Q [Medium] What is the difference between `is` and `==` in Python?
`==` checks whether two values are **equal**. `is` checks whether they are the **same object** in memory. Two separate lists with the same items are `==` but not `is`.

### Q [Easy] Write a program to print the odd numbers from 1 to n.
Loop from 1 to n with a step of 2: in Python `for i in range(1, n + 1, 2): print(i)`; in C `for (i = 1; i <= n; i += 2) printf("%d ", i);`. Mention that stepping by 2 avoids checking every number.

### Q [Medium] Write a program to check whether a string is a palindrome.
Compare characters from both ends moving inwards, or compare the string with its reverse: in Python `s == s[::-1]`. For an interview, also explain the two-pointer version, which uses no extra memory.

### Q [Easy] What is a DBMS? Why do we need one?
A database management system stores, organises and protects data and lets many users query it safely. It avoids duplicate data, keeps data consistent, controls access and supports backup and recovery, which plain files cannot do well.

### Q [Medium] What is normalization? Explain 1NF, 2NF and 3NF.
Normalization removes duplication and update problems. **1NF:** each cell holds a single value and there are no repeating groups. **2NF:** 1NF, and every non-key column depends on the whole primary key. **3NF:** 2NF, and no non-key column depends on another non-key column.

### Q [Easy] What is the difference between a primary key and a foreign key?
A **primary key** uniquely identifies each row in its own table and cannot be NULL. A **foreign key** in another table refers to that primary key, linking the tables and preventing invalid references.

### Q [Medium] What are DDL, DML, DCL and TCL commands?
**DDL** defines structure: CREATE, ALTER, DROP. **DML** changes data: INSERT, UPDATE, DELETE (and SELECT reads it). **DCL** controls access: GRANT, REVOKE. **TCL** manages transactions: COMMIT, ROLLBACK, SAVEPOINT.

### Q [Medium] Write a query to get the number of employees in each department, only for departments with more than 3 employees.
`SELECT dept_id, COUNT(*) AS total FROM employees GROUP BY dept_id HAVING COUNT(*) > 3;` GROUP BY makes one row per department; HAVING filters the groups.

### Q [Medium] Write a query to find employees who earn more than their department's average salary.
`SELECT e.name FROM employees e WHERE e.salary > (SELECT AVG(salary) FROM employees WHERE dept_id = e.dept_id);` The inner query is correlated: it runs for each employee's department.

### Q [Medium] What is a join? What is the difference between INNER and LEFT JOIN?
A join combines rows from two tables on a related column. **INNER JOIN** keeps only rows that match in both tables. **LEFT JOIN** keeps every row of the left table and fills NULLs where the right table has no match.

### Q [Medium] What is a transaction? What are ACID properties?
A transaction is a group of operations treated as one unit, such as a money transfer. **Atomicity:** all or nothing. **Consistency:** rules stay valid. **Isolation:** parallel transactions do not interfere. **Durability:** committed data survives failures.

### Q [Easy] What is an operating system? Give examples.
Software that manages hardware and provides services to programs: it handles processes, memory, files and devices. Examples are Windows, Linux, macOS and Android.

### Q [Medium] What is the difference between a process and a thread?
A **process** is an independent program in execution with its own memory. A **thread** runs inside a process and shares its memory with the process's other threads, so threads are lighter but need synchronisation.

### Q [Medium] What is deadlock and how can it be prevented?
A deadlock is when processes wait on each other's resources forever. It needs mutual exclusion, hold and wait, no preemption and circular wait. It can be prevented by breaking one condition, for example always requesting resources in a fixed order to stop circular wait.

### Q [Easy] What is the difference between RAM and ROM?
**RAM** is fast, temporary memory used by running programs; its contents are lost when power goes off. **ROM** is permanent memory that keeps data without power, such as the firmware that starts the computer.

### Q [Easy] What is an IP address? What is a MAC address?
An **IP address** identifies a device on a network and can change (for example 192.168.1.5). A **MAC address** is a hardware address burned into the network card and normally does not change. IP is used for routing between networks; MAC for delivery within a local network.

### Q [Easy] What is the difference between a switch and a router?
A **switch** connects devices within one local network and forwards data using MAC addresses. A **router** connects different networks (such as your home network and the internet) and forwards data using IP addresses.

### Q [Easy] What is cloud computing?
Using servers, storage and software over the internet instead of owning them, paying for what you use. Examples: AWS, Microsoft Azure and Google Cloud. Infosys's cloud offering is called **Infosys Cobalt**.

### Q [Easy] What is the software development life cycle?
The stages of building software: requirements, design, coding, testing, deployment and maintenance. Most teams now follow **Agile**, delivering in short sprints and improving with feedback.

### Q [Easy] What is the difference between verification and validation in testing?
**Verification** asks "are we building the product right?": reviews and checks against the specification. **Validation** asks "are we building the right product?": testing that the software meets the user's real needs.

:::tip
If you are asked to write code, say your approach first, write it neatly, then walk through it with a small example. Interviewers watch how you think, not just the final line.
:::

:::practice mock-interview
Practise an Infosys-style technical round in the Mock Interview Agent.
:::
