---
title: Cognizant technical interview questions
summary: The project, programming, OOP, DBMS, SQL, OS, networking and web questions candidates report from Cognizant GenC and GenC Next technical interviews, with clear answers.
kind: qa
takeaways:
- Your project comes first; be ready to explain every tool you used
- OOP, DBMS and SQL appear in almost every Cognizant technical interview
- GenC Next and Pro interviews go deeper into coding, SQL and web basics
---
These questions are reported by candidates from 2025 – 2026 Cognizant drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Explain your final-year project.
Cover four points in about two minutes: the **problem**, the **technology** and why you chose it, **your part** in the team, and **one challenge** you solved. Expect follow-up questions on every tool you mention.

### Q [Easy] Which programming language are you most comfortable with, and why?
Pick one you have really used. Give a reason linked to your work: "Java, because I used it in my project for the backend, and I like its strong typing and large library." Expect questions in that language next.

### Q [Easy] What are the four pillars of OOP?
**Encapsulation** (keeping data private and changing it through methods), **abstraction** (showing only what is needed), **inheritance** (a class reusing another class's code) and **polymorphism** (one method name behaving differently for different objects). Give one example, such as a `Vehicle` class with `Car` and `Bike` subclasses.

### Q [Medium] What is the difference between method overloading and overriding?
**Overloading:** the same method name with different parameters in the same class, chosen at compile time. **Overriding:** a subclass gives its own version of a parent method with the same signature, chosen at run time.

### Q [Medium] What is the difference between an abstract class and an interface?
An **abstract class** can have state (fields), constructors and both abstract and normal methods; a class can extend only one. An **interface** defines a contract of methods (with default methods allowed in modern Java); a class can implement many interfaces.

### Q [Medium] What is the difference between `final`, `finally` and `finalize` in Java?
`final` makes a variable constant, a method impossible to override, or a class impossible to extend. `finally` is a block after try/catch that always runs. `finalize()` was a method called before garbage collection; it is deprecated and should not be used.

### Q [Medium] What is the difference between a list and a tuple in Python?
A **list** is mutable (you can add, remove and change items) and uses square brackets. A **tuple** is immutable and uses parentheses. Tuples are slightly faster and can be dictionary keys.

### Q [Easy] Write a program to reverse a number.
Repeatedly take the last digit and add it to the result: `rev = 0; while n > 0: rev = rev * 10 + n % 10; n //= 10`. For 1234 the result is 4321. Mention that this drops leading zeros (1200 becomes 21).

### Q [Medium] Write a program to check whether a number is prime.
Return false for numbers below 2. Then check divisors from 2 up to √n: if any divides n, it is not prime. Checking up to √n is enough because factors come in pairs.

### Q [Medium] What is the difference between an array and a linked list?
An **array** stores items next to each other in memory, giving O(1) access by index but costly inserts in the middle. A **linked list** stores nodes with pointers, giving O(1) insert or delete once you are at the position but O(n) access by index.

### Q [Medium] What is the difference between a stack and a queue?
A **stack** is last in, first out (like a pile of plates): push and pop at the top. A **queue** is first in, first out (like a ticket line): add at the back, remove from the front. Stacks are used for undo and function calls; queues for task scheduling and BFS.

### Q [Easy] What is a primary key? Can a table have two?
A primary key uniquely identifies each row and cannot be NULL. A table has only **one** primary key, but it can be made of several columns (a composite key). Other unique columns can use a UNIQUE constraint.

### Q [Medium] What is the difference between DELETE, TRUNCATE and DROP?
**DELETE** removes chosen rows (with WHERE) and can be rolled back. **TRUNCATE** removes all rows quickly but keeps the table structure. **DROP** removes the whole table, structure and data.

### Q [Medium] What is the difference between WHERE and HAVING?
**WHERE** filters rows before grouping. **HAVING** filters groups after GROUP BY, so it can use aggregates like `COUNT(*) > 1`.

### Q [Medium] Write a query to find the second-highest salary.
`SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary) FROM employees);` This works even if several people share the highest salary.

### Q [Medium] What are the types of joins?
**INNER JOIN** returns matching rows from both tables. **LEFT JOIN** returns every row from the left table, with NULLs where there is no match. **RIGHT JOIN** is the reverse. **FULL OUTER JOIN** returns all rows from both. A **self join** joins a table to itself, for example employees and their managers.

### Q [Medium] What is normalization?
Organising tables to remove repeated data and update problems. **1NF:** single values in each cell. **2NF:** no column depends on only part of a composite key. **3NF:** no non-key column depends on another non-key column.

### Q [Medium] What is an index? When can it slow things down?
An index is a separate sorted structure that makes searches on a column much faster, like a book's index. It slows down INSERT, UPDATE and DELETE because the index must be updated too, and it uses extra storage.

### Q [Medium] What is the difference between a process and a thread?
A **process** is a running program with its own memory. A **thread** is a smaller unit inside a process that shares its memory with other threads. Threads are lighter to create but need care to avoid conflicts.

### Q [Medium] What is virtual memory?
A technique that lets programs use more memory than the physical RAM by keeping parts of them on disk and swapping pages in when needed. Too much swapping (thrashing) makes the system slow.

### Q [Easy] What happens when you type a URL into a browser?
The browser finds the server's IP address through **DNS**, opens a connection (**TCP**, with **TLS** for HTTPS), sends an **HTTP request**, receives the HTML response, then loads CSS, JavaScript and images and renders the page.

### Q [Easy] What is the difference between HTTP and HTTPS?
HTTPS is HTTP with **encryption** (TLS). It protects data such as passwords from being read or changed on the way, and it proves the website's identity with a certificate.

### Q [Medium] What is the DOM?
The Document Object Model is the browser's tree of objects representing the page. JavaScript uses it to read and change the page, for example `document.getElementById("title").textContent = "Hello"`.

### Q [Medium] What is the difference between `let`, `const` and `var` in JavaScript?
`var` is function-scoped and hoisted. `let` and `const` are block-scoped; `const` cannot be reassigned (although an object it points to can still change). Use `const` by default and `let` when the value must change.

### Q [Easy] What is the software development life cycle?
The stages of building software: requirements, design, development, testing, deployment and maintenance. Most teams use **Agile**, working in short sprints and adjusting based on feedback.

### Q [Easy] What is cloud computing? Name the service models.
Using computing resources over the internet and paying for what you use. **IaaS** gives virtual machines and storage (for example AWS EC2), **PaaS** gives a platform to deploy code (for example Azure App Service), and **SaaS** gives ready software (for example Gmail).

:::tip
When you do not know an answer, say what you do know about the topic and how you would find the rest. Cognizant interviewers value honesty over a guess.
:::

:::practice mock-interview
Practise a Cognizant-style technical round in the Mock Interview Agent.
:::
