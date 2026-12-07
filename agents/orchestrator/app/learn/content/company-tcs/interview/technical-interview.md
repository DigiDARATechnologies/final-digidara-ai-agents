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

### Q [Medium] What is the difference between a clustered and a non-clustered index?
A **clustered index** decides the physical order of rows in the table, so a table can have only one (often the primary key). A **non-clustered index** is a separate structure that points to the rows; a table can have many. Both speed up searches.

### Q [Medium] What is a view in SQL?
A view is a **saved query** that behaves like a virtual table. It does not store data itself (unless it is a materialised view). Views simplify complex queries and can hide columns users should not see.

### Q [Medium] Write a query to find the second highest salary.
`SELECT MAX(salary) FROM employee WHERE salary < (SELECT MAX(salary) FROM employee);` The inner query finds the highest salary; the outer query finds the highest one below it. This is one of the most-asked SQL questions in TCS interviews.

### Q [Easy] What is the difference between UNION and UNION ALL?
Both combine the results of two queries with the same columns. **UNION** removes duplicate rows; **UNION ALL** keeps them and is faster because it does not check for duplicates.

### Q [Medium] What is virtual memory?
A technique where the operating system uses part of the disk as if it were extra RAM. Programs can be larger than physical memory, and only the parts in use are kept in RAM. Moving pages between RAM and disk too often is called **thrashing**.

### Q [Medium] What is paging?
Memory is divided into fixed-size blocks: **pages** in a program's logical memory and **frames** in physical memory. A page table maps pages to frames, so a program does not need one continuous block of RAM. This removes external fragmentation.

### Q [Medium] Name some CPU scheduling algorithms.
**FCFS** (first come, first served), **SJF** (shortest job first), **Round Robin** (each process gets a fixed time slice in turn) and **Priority scheduling**. Round Robin is fair and common in time-sharing systems; SJF gives the lowest average waiting time but needs to know job lengths.

### Q [Medium] What is a semaphore?
A variable used to control access to a shared resource by several processes. A **binary semaphore** (like a mutex) allows one process at a time; a **counting semaphore** allows up to n. Operations `wait()` and `signal()` decrease and increase it.

### Q [Easy] What is the difference between HTTP and HTTPS?
**HTTPS** is HTTP over **TLS** encryption. Data between the browser and the server is encrypted and the server's identity is verified with a certificate, so passwords and card details cannot be read in transit. HTTP uses port 80; HTTPS uses port 443.

### Q [Easy] What is DNS?
The Domain Name System translates names like `www.tcs.com` into IP addresses that computers use to connect. It works like the internet's phone book.

### Q [Medium] What is the difference between IPv4 and IPv6?
**IPv4** addresses are 32 bits (about 4.3 billion addresses, written like 192.168.1.1). **IPv6** addresses are 128 bits (written in hexadecimal, like 2001:db8::1), giving a practically unlimited number of addresses, and were introduced because IPv4 addresses were running out.

### Q [Easy] What is SDLC? Name its phases.
The Software Development Life Cycle is the process of building software: **requirements, design, development, testing, deployment and maintenance**. Models include Waterfall (one phase after another) and Agile (short repeated cycles).

### Q [Easy] What is Agile? What is a sprint?
Agile is a way of working in **short cycles**, delivering small working parts often and adapting to feedback. In Scrum, each cycle is a **sprint**, usually two weeks, with daily stand-up meetings and a review at the end. Most TCS projects follow Agile.

### Q [Easy] What is the difference between black-box and white-box testing?
**Black-box testing** checks what the software does from the outside, using inputs and expected outputs, without looking at the code. **White-box testing** checks the internal code paths, conditions and loops, and is usually done by developers.

### Q [Easy] What is the difference between compiler and interpreter?
A **compiler** translates the whole program into machine code before running it (C, C++), so errors are reported together and the program runs fast. An **interpreter** translates and runs line by line (Python), so it stops at the first error. Java compiles to bytecode, which the JVM then runs.

:::tip
When you do not know an answer, say: "I am not sure, but I think it works like this…" or "I have not used that yet; I would learn it from the documentation." TCS interviewers value honesty much more than a guessed answer.
:::

:::practice mock-interview
Practise a TCS-style technical round in the Mock Interview Agent.
:::
