---
title: TCS technical interview questions
summary: The project, programming, OOP, SQL, OS and networking questions candidates report from TCS technical rounds, with clear answers.
kind: qa
takeaways:
- Expect questions on your own project first, then on the language you wrote in your resume
- SQL, OOP and OS basics are asked in almost every TCS technical round
- If you write code, explain your logic out loud while you write
---
These questions are reported by candidates from 2026 TCS drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Tell me about your final-year project.
Answer in four parts, in about two minutes: **the problem** it solves, **the technology** you used and why, **your own part** in the team, and **one challenge** you solved. Be ready for follow-up questions on every tool you mention, because TCS interviewers pick questions from your resume.

### Q [Easy] Which programming language are you most comfortable with, and why?
Name one language and be honest. For example: "Python, because I used it for my project and for most of my practice problems. I am comfortable with lists, dictionaries, functions, classes and file handling." Do not name a language you cannot write code in during the interview.

### Q [Easy] What are the four pillars of OOP?
**Encapsulation:** keeping data and the methods that work on it together, and hiding internal details. **Abstraction:** showing only what is needed, like a car's steering wheel hiding the engine. **Inheritance:** a class reusing another class's properties, like `Car` from `Vehicle`. **Polymorphism:** one name, many forms, such as method overloading and overriding.

### Q [Medium] What is the difference between method overloading and overriding?
**Overloading** is the same method name with different parameters in the same class, decided at compile time. **Overriding** is a child class giving its own version of a parent method with the same signature, decided at run time.

### Q [Easy] What is the difference between WHERE and HAVING?
**WHERE** filters rows **before** grouping and cannot use aggregate functions. **HAVING** filters groups **after** GROUP BY and can use aggregates like `COUNT` or `SUM`. Example: `SELECT dept, COUNT(*) FROM emp GROUP BY dept HAVING COUNT(*) > 5;`

### Q [Easy] What is the difference between DELETE, TRUNCATE and DROP?
**DELETE** removes chosen rows (with WHERE), can be rolled back, and keeps the table. **TRUNCATE** removes all rows quickly, keeps the table structure, and usually cannot be rolled back. **DROP** removes the whole table, structure included.

### Q [Medium] What is a primary key, a foreign key and a unique key?
A **primary key** uniquely identifies each row and cannot be NULL; a table has one. A **unique key** also stops duplicates but allows one NULL (in most databases), and a table can have several. A **foreign key** is a column that refers to the primary key of another table, linking the two.

### Q [Medium] What are joins? Name the types.
A join combines rows from two tables on a related column. **INNER JOIN** returns only matching rows. **LEFT JOIN** returns all rows from the left table plus matches. **RIGHT JOIN** is the opposite. **FULL OUTER JOIN** returns all rows from both sides.

### Q [Medium] What is normalization?
Organising tables to remove duplicate data and avoid update problems. **1NF:** each cell holds one value. **2NF:** every non-key column depends on the whole primary key. **3NF:** non-key columns do not depend on other non-key columns.

### Q [Easy] What is the difference between a process and a thread?
A **process** is a running program with its own memory. A **thread** is a smaller unit of work inside a process; threads of the same process share its memory, so they are lighter and faster to create, but they need care to avoid conflicts.

### Q [Medium] What is a deadlock? What conditions cause it?
A deadlock is when two or more processes wait for each other's resources forever. All four conditions must hold: **mutual exclusion**, **hold and wait**, **no preemption** and **circular wait**. Breaking any one of them prevents deadlock.

### Q [Easy] What is the difference between TCP and UDP?
**TCP** is connection-based and reliable: it checks delivery and order (used for web pages, email). **UDP** is connectionless and faster but does not guarantee delivery (used for video calls, games, DNS).

### Q [Medium] Name the layers of the OSI model.
From bottom to top: **Physical, Data Link, Network, Transport, Session, Presentation, Application**. A memory line: "Please Do Not Throw Sausage Pizza Away".

### Q [Medium] Write code to find the second largest element in an array.
Candidates report this exact question. Use one pass: keep `first` and `second`; when a number beats `first`, move `first` to `second`; when it is between them (and not equal to `first`), update `second`. Explain that it runs in O(n), better than sorting in O(n log n). The full tested code is in the coding lesson of this course.

### Q [Easy] What is the difference between an array and a linked list?
An **array** stores items next to each other in memory, so reading by index is fast (O(1)) but inserting in the middle is slow. A **linked list** stores items as nodes pointing to the next, so inserting is fast once you are at the position, but reading by index is slow (O(n)).

### Q [Medium] What is cloud computing? Name the service models.
Using computing resources (servers, storage, software) over the internet and paying for what you use. **IaaS** gives raw infrastructure (e.g. virtual machines), **PaaS** gives a platform to deploy code, and **SaaS** gives ready software (e.g. email).

:::tip
When you do not know an answer, say: "I am not sure, but I think it works like this…" or "I have not used that yet; I would learn it from the documentation." TCS interviewers value honesty much more than a guessed answer.
:::

:::practice mock-interview
Practise a TCS-style technical round in the Mock Interview Agent.
:::
