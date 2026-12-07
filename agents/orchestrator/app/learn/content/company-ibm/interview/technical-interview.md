---
title: IBM technical interview questions
summary: The project, programming, OOP, data structures, DBMS, SQL, OS, networking and cloud questions candidates report from IBM interviews, with clear answers.
kind: qa
takeaways:
- Expect your project and your coding test solutions first
- OOP, DBMS, SQL and basic cloud concepts appear in most IBM technical interviews
- You may be asked to write code in a shared editor and explain its complexity
---
These questions are reported by candidates from 2025 – 2026 IBM drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Explain your final-year project.
Cover the **problem**, the **technology** and why you chose it, **your part**, and **one challenge** you solved, in about two minutes. Expect detailed follow-ups, so only mention tools you really used.

### Q [Medium] Explain how you solved one of the coding test problems.
Describe the problem in one line, your approach, why it is correct and its time and space complexity. If you did not pass every test case, say what you think failed and how you would fix it. Honest analysis is valued.

### Q [Easy] What is the difference between a class and an object?
A **class** is a blueprint that defines data and behaviour. An **object** is an instance of a class with its own values. `Employee` is a class; an employee named Asha with ID 101 is an object.

### Q [Medium] What is polymorphism? Give an example.
One interface, many forms. **Compile-time** polymorphism is method overloading (the same method name with different parameters). **Run-time** polymorphism is overriding: a `Shape` reference calling `area()` runs the `Circle` or `Square` version depending on the actual object.

### Q [Medium] What is the difference between an interface and an abstract class?
An **abstract class** can hold state and constructors and partly implemented methods; a class extends only one. An **interface** defines a contract; a class can implement many. Use an interface for a capability (`Comparable`), an abstract class for a shared base with common code.

### Q [Medium] What are access modifiers in Java?
`public` (visible everywhere), `protected` (same package and subclasses), default with no keyword (same package) and `private` (same class only). They support encapsulation.

### Q [Medium] What is the difference between `==` and `.equals()` in Java?
`==` compares **references** for objects (whether they are the same object). `.equals()` compares **content**, when the class overrides it, as `String` does. Two separate `String` objects with the same text are `.equals()` but may not be `==`.

### Q [Medium] What is the difference between ArrayList and LinkedList?
`ArrayList` uses a resizable array: fast O(1) access by index, slower inserts in the middle. `LinkedList` uses linked nodes: fast inserts and removals at the ends or at an iterator position, slow access by index.

### Q [Medium] How does a hash map work?
A hash function turns the key into a bucket index. Lookups go straight to that bucket, so get and put are O(1) on average. When several keys share a bucket (a collision), they are stored together and compared with `equals()`.

### Q [Medium] What is the difference between a tree and a graph?
A **tree** is a connected graph with no cycles and a single path between any two nodes, usually with a root. A **graph** can have cycles, separate parts and directed or weighted edges. Trees model hierarchies; graphs model networks such as roads or friendships.

### Q [Medium] What is dynamic programming?
Solving a problem by breaking it into overlapping sub-problems and storing their answers so each is solved once. Examples: Fibonacci with memoisation, coin change, longest common subsequence.

### Q [Easy] What is SQL? What is the difference between SQL and NoSQL databases?
SQL is the language for relational databases, which store data in tables with a fixed schema and support joins and transactions (MySQL, PostgreSQL, IBM Db2). NoSQL databases store documents, key-value pairs or graphs with a flexible schema and scale out easily (MongoDB, Redis, Cassandra).

### Q [Medium] What is the difference between RANK and DENSE_RANK?
Both rank rows in order and give ties the same rank. **RANK** leaves gaps after ties (1, 2, 2, 4); **DENSE_RANK** does not (1, 2, 2, 3). **ROW_NUMBER** gives every row a different number.

### Q [Medium] Write a query to find duplicate email addresses.
`SELECT email, COUNT(*) FROM users GROUP BY email HAVING COUNT(*) > 1;` GROUP BY collects identical emails, and HAVING keeps only those that appear more than once.

### Q [Medium] What is indexing, and what is the trade-off?
An index is a sorted structure (often a B-tree) that speeds up searches on a column. The trade-off is extra storage and slower inserts, updates and deletes, because the index must be updated too.

### Q [Medium] What is the difference between multitasking and multithreading?
**Multitasking** runs several processes, each with its own memory, by switching between them. **Multithreading** runs several threads inside one process that share its memory, which is lighter but needs synchronisation.

### Q [Medium] What is a semaphore?
A counter used to control access to shared resources by multiple threads or processes. A thread waits (decrements) before using the resource and signals (increments) after. A binary semaphore works like a lock.

### Q [Easy] What is the difference between HTTP GET and POST?
**GET** requests data and puts parameters in the URL; it should not change anything on the server. **POST** sends data in the request body, typically to create or change something, such as submitting a form.

### Q [Easy] What is an API? What is a REST API?
An API is a defined way for programs to talk to each other. A **REST API** uses HTTP methods (GET, POST, PUT, DELETE) on resource URLs such as `/employees/5` and usually exchanges JSON.

### Q [Easy] What is hybrid cloud?
Using a mix of **on-premises or private cloud** and **public cloud**, managed together, so workloads can run where they fit best for cost, security or regulation. Hybrid cloud is a central part of IBM's strategy, supported by Red Hat OpenShift.

### Q [Medium] What are containers? How are they different from virtual machines?
A **container** packages an application with its libraries and shares the host's operating system kernel, so it is light and starts in seconds (Docker). A **virtual machine** includes a full guest operating system, so it is heavier but more isolated. **Kubernetes** (and Red Hat OpenShift, built on it) manages many containers.

### Q [Easy] What is machine learning?
Building programs that learn patterns from data instead of following only hand-written rules. For example, a model trained on past emails learns to flag spam. IBM's AI platform for businesses is **watsonx**.

### Q [Easy] What is the difference between Git merge and rebase?
Both bring changes from one branch into another. **Merge** keeps the history as it happened and adds a merge commit. **Rebase** replays your commits on top of the other branch, giving a straight, cleaner history; avoid rebasing branches others are already using.

:::tip
When you write code in the interview, talk through your approach, then test it on a small example out loud. IBM interviewers often care more about your reasoning than about perfect syntax.
:::

:::practice mock-interview
Practise an IBM-style technical round in the Mock Interview Agent.
:::
