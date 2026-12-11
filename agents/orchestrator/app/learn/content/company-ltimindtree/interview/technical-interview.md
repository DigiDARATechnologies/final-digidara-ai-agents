---
title: LTM technical interview questions
summary: The project, Java, Python, OOP, data structure, SQL, OS, networking, cloud and data questions candidates report from LTM (LTIMindtree) fresher interviews, with clear answers.
kind: qa
takeaways:
- Expect your project first, then Java or Python basics, OOP and SQL
- Interviewers value clear explanations and fundamentals over advanced algorithms
- You may be asked to write a short program or query live
---
These questions are reported by candidates from recent LTIMindtree / LTM drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Introduce yourself and explain your project.
Give a 30-second introduction, then explain the project: the **problem**, the **architecture** (front end, back end, database), **your role** and **one challenge**. Be ready to draw a simple diagram or explain the database tables.

### Q [Medium] Why did you choose that technology stack for your project?
Give a real reason for each choice: "We used React because the UI had many reusable components, Spring Boot because the team knew Java, and MySQL because our data was relational." Mention one alternative you considered.

### Q [Easy] What is the difference between JDK, JRE and JVM?
The **JVM** runs Java bytecode. The **JRE** is the JVM plus the libraries needed to run programs. The **JDK** is the JRE plus tools such as the compiler, used to write programs.

### Q [Medium] Why is String immutable in Java?
For **security** (strings hold things like file paths and URLs), for **thread safety**, and so the **string pool** can safely share one object between many references. To build strings in a loop, use `StringBuilder`.

### Q [Medium] What is the difference between an abstract class and an interface?
An **abstract class** can hold state (fields), constructors and both abstract and concrete methods; a class can extend only one. An **interface** is a contract; a class can implement many. Use an abstract class for shared code and an interface for a capability ("can be compared", "can be saved").

### Q [Medium] What is the difference between `throw` and `throws` in Java?
`throw` actually raises an exception inside a method: `throw new IllegalArgumentException("bad input");`. `throws` in a method signature declares that the method may pass an exception to its caller.

### Q [Medium] What are lambda expressions and streams in Java?
A **lambda** is a short anonymous function, such as `x -> x * 2`. **Streams** process collections in a pipeline: `list.stream().filter(x -> x > 10).map(x -> x * 2).toList();`. They make data-processing code shorter and clearer.

### Q [Medium] What are decorators in Python?
A decorator is a function that wraps another function to add behaviour without changing its code, written with `@name` above the function. Common uses are logging, timing and checking permissions.

### Q [Medium] What is the difference between a list and a generator in Python?
A **list** stores all its items in memory at once. A **generator** produces items one at a time when asked (using `yield`), so it uses very little memory for large or endless sequences.

### Q [Easy] Explain the four pillars of OOP with your project.
Use your own classes: for example, a `User` class that hides its password (**encapsulation**), an `Admin` that extends `User` (**inheritance**), a `notify()` method that sends email or SMS depending on the type (**polymorphism**), and a `PaymentService` interface that hides how payment works (**abstraction**).

### Q [Medium] What is a hash map, and how does it handle collisions?
It stores key-value pairs and finds a value from its key in O(1) on average, using a hash function to choose a bucket. When two keys land in the same bucket (a **collision**), they are stored in a list or tree in that bucket (Java uses a tree when a bucket gets large).

### Q [Medium] Write a program to reverse a string without using reverse functions.
Use two pointers from both ends and swap until they meet, or build the result by reading from the last character to the first. Mention that in Java you would use a `char[]` or `StringBuilder`, because strings are immutable.

### Q [Medium] Write a program to find the frequency of each character in a string.
Loop through the string and keep a count for each character in a dictionary (Python) or `HashMap` (Java). O(n) time. Use a `LinkedHashMap` in Java to keep the order of first appearance.

### Q [Medium] What is the difference between WHERE and HAVING?
**WHERE** filters rows before grouping and cannot use aggregate functions. **HAVING** filters groups after GROUP BY, for example `HAVING COUNT(*) > 2`.

### Q [Medium] Write a query to find the second highest salary.
`SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary) FROM employees);` Explain that the inner query finds the top salary and the outer query finds the highest below it.

### Q [Medium] What is the difference between INNER JOIN and LEFT JOIN?
**INNER JOIN** returns only rows that match in both tables. **LEFT JOIN** returns all rows from the left table, with NULLs where there is no match on the right. For example, listing every department, including those with no employees, needs a LEFT JOIN.

### Q [Medium] What is normalization, and when would you denormalize?
Normalization splits data into related tables to remove duplication and update problems (1NF, 2NF, 3NF). You might **denormalize** (keep some duplicate data) to make frequent read-heavy queries faster, for example in reports and analytics.

### Q [Medium] What are stored procedures and triggers?
A **stored procedure** is saved SQL code you call by name, for repeated tasks. A **trigger** runs automatically when an event happens on a table, such as an INSERT or UPDATE, for example to write an audit log.

### Q [Medium] What is the difference between multiprogramming, multitasking and multithreading?
**Multiprogramming** keeps several programs in memory so the CPU is never idle. **Multitasking** switches the CPU rapidly between tasks so they appear to run together. **Multithreading** runs several threads of one program at the same time.

### Q [Medium] What is the difference between TCP and UDP? Give examples.
**TCP** is reliable and ordered, with a connection set up first: web browsing, email, file transfer. **UDP** is faster with no guarantee of delivery: video calls, online games, DNS lookups.

### Q [Medium] What happens when you enter a URL in the browser?
DNS finds the server's IP address, the browser opens a TCP connection (with TLS for HTTPS), sends an HTTP request, the server returns HTML, and the browser loads CSS, JavaScript and images and renders the page.

### Q [Easy] What is cloud computing? Name the major cloud providers.
Using servers, storage, databases and software over the internet, paying for what you use. The major providers are **Amazon Web Services (AWS)**, **Microsoft Azure** and **Google Cloud**.

### Q [Medium] What is the difference between a virtual machine and a container?
A **virtual machine** includes a full operating system on top of a hypervisor, so it is heavy and slow to start. A **container** (Docker) shares the host OS kernel and packages only the app and its dependencies, so it is light and starts in seconds.

### Q [Medium] What is a REST API?
A way for systems to communicate over HTTP using resources and standard methods: **GET** (read), **POST** (create), **PUT/PATCH** (update) and **DELETE**. It is stateless: each request carries everything the server needs.

### Q [Medium] What is the difference between data analytics, data science and AI?
**Data analytics** studies past data to explain what happened. **Data science** builds models, often with machine learning, to predict what will happen. **AI** is the broader goal of making systems perform tasks that need human intelligence.

### Q [Medium] What is Git? What is the difference between merge and rebase?
Git is a version control system. **Merge** combines two branches and keeps both histories with a merge commit. **Rebase** moves your commits on top of another branch, giving a straight-line history. Do not rebase branches others are already using.

### Q [Medium] What is the difference between functional and non-functional requirements?
**Functional** requirements describe what the system does ("users can reset their password"). **Non-functional** requirements describe how well it does it: performance, security, scalability, usability.

### Q [Medium] What new technology are you learning?
Pick one you have actually used, such as cloud, data engineering or generative AI. Say what you built, what you learned and how it could help a client. LTM's main services include cloud, data and AI, so these are good choices.

:::tip
LTM interviewers often ask "Why?" after your answer. Prepare the reason behind each answer, not just the definition.
:::

:::practice mock-interview
Practise an LTM technical round in the Mock Interview Agent.
:::

:::practice leetcode focus=oop
Practise interview coding questions in Coding Practice.
:::
