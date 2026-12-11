---
title: Accenture technical interview questions
summary: The project, programming, OOP, data structure, DBMS, SQL, cloud, security and software engineering questions candidates report from Accenture interviews, with clear answers.
kind: qa
takeaways:
- Accenture usually has one interview mixing technical and HR questions
- Expect your project, one programming language, OOP, DBMS and cloud basics
- Clear, structured answers matter as much as technical depth
---
These questions are reported by candidates from recent Accenture drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Tell me about your final-year project.
In about two minutes: the **problem**, the **technologies** and why, **your role**, **one challenge** you solved and the **result**. Accenture interviewers often ask how the project could help a real business, so think about that too.

### Q [Easy] Which programming language do you know best? Rate yourself out of 10.
Name one language you really know and give an honest rating, usually 6 or 7. A rating of 9 or 10 invites very hard questions. Back it up: "I rate myself 7 in Java; I used it for my project's back end and for coding practice."

### Q [Easy] What is the difference between C, C++ and Java?
**C** is procedural and close to the hardware. **C++** adds object-oriented features to C and still allows low-level control. **Java** is fully object-oriented, runs on the JVM (platform independent) and manages memory automatically.

### Q [Easy] Explain OOP with a real-life example.
Take a **car**: its engine details are hidden (**encapsulation** and **abstraction**), an electric car is a kind of car (**inheritance**), and pressing the accelerator works differently in petrol and electric cars (**polymorphism**).

### Q [Medium] What is a constructor? What is a default constructor?
A constructor runs when an object is created and sets its starting values; it has the class's name and no return type. A **default constructor** takes no parameters. If you write no constructor, Java provides one automatically.

### Q [Medium] What is the difference between an array and an ArrayList in Java?
An **array** has a fixed size and can hold primitives. An **ArrayList** grows automatically, holds only objects (with autoboxing for primitives) and offers methods such as `add`, `remove` and `contains`.

### Q [Medium] What is exception handling? Name some common exceptions.
Handling run-time errors with `try`, `catch` and `finally` so the program does not crash. Common ones: `NullPointerException`, `ArrayIndexOutOfBoundsException`, `ArithmeticException` (divide by zero) and `NumberFormatException`.

### Q [Easy] What is the difference between a stack and a queue?
A **stack** is last-in, first-out, like a pile of plates. A **queue** is first-in, first-out, like a line at a ticket counter.

### Q [Medium] Write a program to check whether a number is a palindrome.
Reverse the number digit by digit (`rev = rev * 10 + n % 10`, then `n = n / 10`) and compare it with a saved copy of the original. Mention saving the original, because the loop changes n.

### Q [Medium] Write a program to find the factorial of a number.
Multiply from 1 to n in a loop, or use recursion: `fact(n) = 1 if n <= 1 else n * fact(n - 1)`. Mention that the loop avoids deep recursion for large n, and that factorials grow very fast (use `long` or big integers).

### Q [Easy] What is a DBMS? What is the difference between DBMS and RDBMS?
A **DBMS** stores and manages data. An **RDBMS** stores data in related tables with keys and supports SQL and constraints, for example MySQL, Oracle and SQL Server.

### Q [Medium] What are primary and foreign keys?
A **primary key** uniquely identifies each row and cannot be NULL. A **foreign key** in another table refers to it, linking the two tables and preventing invalid references.

### Q [Medium] Write a query to find employees whose salary is above the average.
`SELECT name, salary FROM employees WHERE salary > (SELECT AVG(salary) FROM employees);`

### Q [Medium] What is the difference between DELETE and TRUNCATE?
**DELETE** removes selected rows with a WHERE clause and can be rolled back. **TRUNCATE** removes all rows quickly, keeps the table structure, and usually cannot be rolled back.

### Q [Medium] What is a join? Explain with an example.
A join combines rows from two tables on a related column. For example, joining `employees` and `departments` on `dept_id` shows each employee with their department name. INNER JOIN keeps only matches; LEFT JOIN keeps all employees even without a department.

### Q [Easy] What is cloud computing? What are its benefits?
Using computing resources over the internet and paying for what you use. Benefits: no upfront hardware cost, quick scaling, global reach, managed maintenance and built-in backup and security tools.

### Q [Medium] What is the difference between IaaS, PaaS and SaaS?
**IaaS** gives virtual machines and storage (AWS EC2). **PaaS** gives a platform to deploy apps without managing servers (Azure App Service). **SaaS** gives finished software over the internet (Microsoft 365, Salesforce).

### Q [Medium] What is cybersecurity? How do you protect an application?
Protecting systems and data from attacks. For an application: validate all input, use parameterised queries against SQL injection, store passwords as salted hashes, use HTTPS, apply MFA, keep software updated and give users only the access they need.

### Q [Medium] What is the software development life cycle? Which model is most used today?
Requirements, design, development, testing, deployment and maintenance. **Agile** (often Scrum) is the most used today: work is delivered in short sprints with regular feedback from the client.

### Q [Medium] What is the difference between functional and non-functional testing?
**Functional testing** checks what the system does (for example, login works with correct details). **Non-functional testing** checks how well it works: performance, load, security and usability.

### Q [Medium] What is an API?
An **Application Programming Interface** is a defined way for programs to communicate. For example, a weather app calls a weather service's API to get today's forecast, without knowing how that service is built.

### Q [Medium] What is artificial intelligence? Give a business example.
AI is the ability of software to perform tasks that normally need human intelligence, such as understanding language or recognising patterns. Business examples include chatbots for customer support, fraud detection in banking and demand forecasting in retail.

### Q [Medium] What is SAP or Salesforce? (for Packaged App Development roles)
They are **enterprise software platforms**. **SAP** runs core business processes such as finance, supply chain and HR. **Salesforce** is a cloud platform for customer relationship management (CRM). PADA roles configure and customise such platforms for clients; you do not need deep knowledge, just a basic idea and willingness to learn.

### Q [Medium] Which technology trend interests you, and why?
Choose one you have explored: AI, cloud, cybersecurity or data. Say what you learned or built and how it could create value for a client. This matches Accenture's focus on client value.

:::tip
If you do not know an answer, say "I'm not sure, but I think..." and reason it out, or say how you would find out. Accenture interviewers value honesty and a willingness to learn.
:::

:::practice mock-interview
Practise an Accenture technical round in the Mock Interview Agent.
:::

:::practice leetcode focus=oop
Practise interview coding questions in Coding Practice.
:::
