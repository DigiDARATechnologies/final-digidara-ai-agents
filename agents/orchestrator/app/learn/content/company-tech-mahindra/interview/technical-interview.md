---
title: Tech Mahindra technical interview questions
summary: The project, Java, OOP, data structure, DBMS, SQL, OS, networking and telecom questions candidates report from Tech Mahindra fresher interviews, with clear answers.
kind: qa
takeaways:
- Expect your project first, then Java/OOP basics, data structures and SQL
- Networking questions are common because of Tech Mahindra's telecom work
- Explain the code you wrote in the test, including its complexity
---
These questions are reported by candidates from recent Tech Mahindra drives. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] Explain your final-year project.
In about two minutes: the **problem**, the **technologies** and why you chose them, **your part**, and **one challenge** you solved. Expect follow-up questions on every tool you mention.

### Q [Medium] Explain the code you wrote in the coding test.
State the problem, your approach and its time complexity. If a test case failed, say what you think went wrong (often an edge case) and how you would fix it.

### Q [Easy] What are the main features of Java?
Object-oriented, platform independent (bytecode on the JVM), automatic memory management (garbage collection), strongly typed, multithreaded and secure, with a large standard library.

### Q [Medium] What is a singleton class? How do you create one in Java?
A class that allows **only one object**. Make the constructor **private**, keep a **private static** instance, and give a **public static** method such as `getInstance()` that creates the object the first time and returns the same one afterwards. Used for things like configuration or logging.

### Q [Medium] What is serialization in Java?
Converting an object into a stream of bytes so it can be saved to a file or sent over a network; **deserialization** rebuilds it. The class implements the `Serializable` interface, and fields marked `transient` are not saved.

### Q [Medium] What is the Java Collections Framework? Name the main interfaces.
A set of classes and interfaces for storing groups of objects. **List** (ordered, allows duplicates: `ArrayList`, `LinkedList`), **Set** (no duplicates: `HashSet`, `TreeSet`), **Map** (key-value pairs: `HashMap`, `TreeMap`) and **Queue** (`PriorityQueue`, `ArrayDeque`).

### Q [Medium] What is the difference between ArrayList and LinkedList?
**ArrayList** uses a dynamic array: fast access by index (O(1)) but slow insertion in the middle. **LinkedList** uses linked nodes: fast insertion and deletion once you are at the position, but slow access by index (O(n)).

### Q [Medium] What is the difference between HashMap and Hashtable?
**HashMap** is not synchronised, so it is faster, and it allows one null key and null values. **Hashtable** is synchronised (thread-safe) and allows no null keys or values. For thread-safe use today, `ConcurrentHashMap` is preferred.

### Q [Medium] What is the difference between `final`, `finally` and `finalize`?
**final** is a keyword: a final variable cannot change, a final method cannot be overridden, a final class cannot be extended. **finally** is a block that always runs after try/catch. **finalize** was a method called before garbage collection; it is deprecated and should not be used.

### Q [Medium] What is multithreading? How do you create a thread in Java?
Running several threads at the same time inside one program to use the CPU better. Create a thread by **extending `Thread`** or, preferably, by **implementing `Runnable`** (or using an executor service), then call `start()`.

### Q [Easy] What is the difference between method overloading and overriding?
**Overloading:** same name, different parameters, in the same class; decided at compile time. **Overriding:** a subclass redefines a parent's method with the same signature; decided at run time.

### Q [Easy] What is the difference between a stack and a queue?
A **stack** is LIFO (last in, first out); a **queue** is FIFO (first in, first out). Stacks are used for undo and function calls; queues for scheduling and buffering.

### Q [Medium] How do you detect a loop in a linked list?
Use two pointers: slow moves one step and fast moves two. If they ever meet, there is a loop; if fast reaches the end, there is none. O(n) time and O(1) space (Floyd's algorithm).

### Q [Medium] What is the difference between linear and binary search?
**Linear search** checks each element: O(n), works on any list. **Binary search** halves a **sorted** list each step: O(log n).

### Q [Medium] What is a primary key, and what is a composite key?
A **primary key** uniquely identifies each row and cannot be NULL. A **composite key** is a primary key made of two or more columns together, such as (student_id, course_id) in an enrolment table.

### Q [Medium] Write a query to find the third highest salary.
`SELECT DISTINCT salary FROM employees ORDER BY salary DESC LIMIT 1 OFFSET 2;` Another way is a subquery or `DENSE_RANK()`.

### Q [Medium] What is the difference between UNION and UNION ALL?
**UNION** combines the results of two queries and removes duplicates. **UNION ALL** keeps duplicates and is faster.

### Q [Medium] What is a view in SQL?
A virtual table defined by a query. It stores no data itself; it shows data from the base tables. Used to simplify complex queries and to limit which columns users can see.

### Q [Medium] What is the difference between a process and a thread?
A **process** is a running program with its own memory space. A **thread** runs inside a process and shares its memory, so threads are lighter but need synchronisation.

### Q [Medium] What are the layers of the TCP/IP model?
**Application** (HTTP, DNS, SMTP), **Transport** (TCP, UDP), **Internet** (IP, ICMP) and **Network access / link** (Ethernet, Wi-Fi).

### Q [Medium] What is the difference between IPv4 and IPv6?
**IPv4** uses 32-bit addresses (about 4.3 billion), written like 192.168.1.1. **IPv6** uses 128-bit addresses, written in hexadecimal like 2001:db8::1, giving a practically unlimited number of addresses and built-in features such as easier auto-configuration.

### Q [Medium] What is a MAC address and an IP address? Why do we need both?
A **MAC address** identifies a network card within a local network. An **IP address** identifies a device across networks. IP routes data between networks; MAC delivers it to the right device in the final local network.

### Q [Medium] What is 5G, and how is it different from 4G?
5G is the fifth generation of mobile networks. Compared with 4G, it offers much **higher speed**, **lower delay (latency)** and the ability to connect **many more devices**, enabling uses such as IoT, smart factories and connected vehicles. Tech Mahindra works on 5G and network services for telecom companies.

### Q [Medium] What is IoT?
The **Internet of Things**: everyday devices such as sensors, meters, cameras and machines connected to the internet so they can send data and be controlled remotely. Examples include smart meters, fitness bands and factory sensors.

### Q [Easy] What is cloud computing? What are IaaS, PaaS and SaaS?
Using computing resources over the internet and paying for use. **IaaS** gives servers and storage, **PaaS** gives a platform to build apps on, **SaaS** gives ready-to-use software.

### Q [Medium] What is the software testing life cycle? Name some testing types.
Requirement analysis, test planning, test case design, environment setup, test execution and closure. Types include **unit, integration, system, acceptance, regression** and **performance** testing.

### Q [Medium] What is Agile, and what is a Scrum stand-up?
**Agile** builds software in short iterations with frequent feedback. In **Scrum**, the daily **stand-up** is a short meeting where each member says what they did yesterday, what they will do today and any blockers.

### Q [Medium] Which new technology are you learning, and why?
Choose one you have really worked with: AI/ML, cloud, 5G/IoT, cybersecurity or data analytics. Say what you built or learned and how it could help a client.

:::tip
If you do not know an answer, say so honestly and explain how you would find out. Tech Mahindra interviewers value honesty and a willingness to learn.
:::

:::practice mock-interview
Practise a Tech Mahindra technical round in the Mock Interview Agent.
:::

:::practice leetcode focus=oop
Practise interview coding questions in Coding Practice.
:::
