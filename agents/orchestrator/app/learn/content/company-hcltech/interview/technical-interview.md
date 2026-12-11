---
title: HCLTech technical interview questions
summary: The project, programming, OOP, data structure, DBMS, SQL, OS, networking and cloud questions candidates report from HCLTech fresher interviews, with clear answers.
kind: qa
takeaways:
- Expect your project and resume first, then fundamentals: OOP, data structures, SQL and networking
- Interviews are often short (15 – 30 minutes), so give clear, direct answers
- You may be asked to write a small program or query on the spot
---
These questions are reported by candidates from recent HCLTech drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Walk me through your resume.
Spend about a minute: your degree, your main skills, your project and any internship or certification. Everything on your resume can be questioned, so remove anything you cannot explain.

### Q [Easy] Explain your final-year project.
Cover the **problem**, the **technology stack**, **your contribution** and **one challenge** you solved. HCLTech interviewers often ask "Why did you choose this technology?", so have a reason for each tool.

### Q [Medium] What was the hardest bug in your project, and how did you fix it?
Describe the symptom, how you found the cause (logs, print statements, a debugger, testing smaller parts), the fix, and what you learned. This shows real hands-on work.

### Q [Easy] What is the difference between compiled and interpreted languages?
A **compiled** language (C, C++) is translated into machine code before running, so it runs fast. An **interpreted** language (Python, JavaScript) is executed line by line by an interpreter. Java does both: compiled to bytecode, then run by the JVM.

### Q [Easy] What are the four pillars of OOP? Give a real-life example.
**Encapsulation:** a capsule hides its medicine inside. **Abstraction:** you drive a car without knowing how the engine works. **Inheritance:** a child inherits features from parents. **Polymorphism:** one person is a student in class and a customer in a shop.

### Q [Medium] What is the difference between an interface and an abstract class in Java?
An **abstract class** can have fields, constructors and both abstract and normal methods; a class extends only one. An **interface** defines a contract of methods (with optional default methods since Java 8); a class can implement many interfaces.

### Q [Medium] What is the difference between `==` and `.equals()` in Java?
`==` compares **references** (whether two variables point to the same object). `.equals()` compares **content**, as defined by the class. For strings, always use `.equals()`.

### Q [Medium] What is garbage collection in Java?
The JVM automatically frees memory used by objects that are no longer reachable. The programmer does not call `free()` as in C. `System.gc()` can only request it.

### Q [Medium] What are exceptions? Checked versus unchecked?
Exceptions are errors at run time that can be handled. **Checked** exceptions (like `IOException`) must be handled or declared at compile time. **Unchecked** exceptions (like `NullPointerException`, `ArithmeticException`) happen at run time and need not be declared.

### Q [Easy] What is the difference between a list, a tuple and a dictionary in Python?
A **list** is ordered and changeable. A **tuple** is ordered and cannot be changed. A **dictionary** stores key-value pairs for fast lookup by key.

### Q [Medium] What is a pointer? What is a NULL pointer and a dangling pointer?
A **pointer** stores an address. A **NULL pointer** points to nothing, used to mark "no object". A **dangling pointer** points to memory that has already been freed; using it causes errors.

### Q [Easy] What is the difference between a stack and a queue? Give real uses.
A **stack** is LIFO: browser back button, undo, function calls. A **queue** is FIFO: printer jobs, ticket booking, CPU scheduling.

### Q [Medium] How do you reverse a linked list?
Walk the list with three pointers: previous, current and next. For each node, save next, point current back to previous, then move previous and current one step forward. At the end, previous is the new head. O(n) time, O(1) space.

### Q [Medium] What is the difference between a binary tree and a binary search tree?
In a **binary tree**, each node has at most two children, in any order. In a **BST**, every value in the left subtree is smaller and every value in the right subtree is larger, so searching takes O(log n) when the tree is balanced.

### Q [Medium] What is hashing? What is a collision?
Hashing maps a key to an index using a hash function, for fast lookups. A **collision** is when two keys map to the same index. It is handled by **chaining** (a list at each index) or **open addressing** (finding another free slot).

### Q [Medium] Write a program to find the largest and second largest element in an array in one pass.
Keep two variables, first and second. For each x: if x > first, set second = first and first = x; else if x > second and x != first, set second = x. O(n), one pass.

### Q [Medium] Write a program to check whether two strings are anagrams.
Sort both and compare, O(n log n). Or count each character of the first string and subtract for the second; if all counts are zero, they are anagrams, O(n).

### Q [Easy] What is SQL? Name its command types.
SQL is the language for relational databases. **DDL:** CREATE, ALTER, DROP. **DML:** INSERT, UPDATE, DELETE. **DQL:** SELECT. **DCL:** GRANT, REVOKE. **TCL:** COMMIT, ROLLBACK.

### Q [Medium] What is the difference between a primary key, a unique key and a foreign key?
A **primary key** uniquely identifies each row and cannot be NULL; one per table. A **unique key** also prevents duplicates but can allow NULL; a table can have several. A **foreign key** refers to the primary key of another table.

### Q [Medium] Write a query to find the highest salary in each department.
`SELECT dept_id, MAX(salary) FROM employees GROUP BY dept_id;`

### Q [Medium] Write a query to find duplicate emails in a table.
`SELECT email, COUNT(*) FROM users GROUP BY email HAVING COUNT(*) > 1;`

### Q [Medium] What is an index? Why not index every column?
An index is a data structure (often a B-tree) that speeds up searches on a column. Every index takes space and slows down INSERT, UPDATE and DELETE, because it must also be updated. So index only the columns you search or join on often.

### Q [Medium] What is the difference between paging and segmentation?
**Paging** divides memory into fixed-size blocks (pages), which avoids external fragmentation. **Segmentation** divides it into variable-size logical parts such as code, data and stack.

### Q [Medium] What happens when you type a URL into a browser?
The browser finds the IP address through **DNS**, opens a **TCP** connection (with a TLS handshake for HTTPS), sends an **HTTP request**, the server returns a response, and the browser renders the HTML, CSS and JavaScript.

### Q [Easy] What is the difference between HTTP and HTTPS?
**HTTPS** is HTTP with encryption (TLS). It protects data such as passwords from being read or changed in transit. HTTP uses port 80; HTTPS uses port 443.

### Q [Easy] What is a subnet mask?
It splits an IP address into the **network** part and the **host** part. For example, 255.255.255.0 (/24) means the first three numbers identify the network.

### Q [Easy] What is cloud computing? Name the deployment models.
Delivering computing resources over the internet on demand. Deployment models: **public** (shared provider like AWS or Azure), **private** (for one organisation), **hybrid** (a mix of both) and **community**.

### Q [Medium] What is DevOps?
A way of working that joins development and operations teams to deliver software faster and more reliably, using automation such as **CI/CD pipelines**, version control, automated testing and monitoring.

### Q [Medium] What is the difference between manual and automation testing?
**Manual testing** is done by a person following test cases; good for exploratory and usability testing. **Automation testing** uses scripts and tools (such as Selenium) to run tests repeatedly; good for regression testing.

### Q [Medium] Which new technology interests you, and why?
Choose one you have actually tried: AI/ML, cloud, cybersecurity or data engineering. Say what you built or learned, and how a company like HCLTech could use it for clients.

:::tip
HCLTech technical interviews are often short. Answer in two or three sentences, give one example, and stop. If the interviewer wants more, they will ask.
:::

:::practice mock-interview
Practise an HCLTech technical round in the Mock Interview Agent.
:::

:::practice leetcode focus=oop
Practise interview coding questions in Coding Practice.
:::
