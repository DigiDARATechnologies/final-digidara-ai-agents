---
title: Tech Mahindra technical MCQs
summary: The programming and CS fundamentals multiple-choice questions of the Tech Mahindra technical test, with fact tables, code output questions and explanations.
takeaways:
- Programming MCQs test C, Java, Python, OOP and data structures
- CS MCQs test OS, DBMS, SQL and networking, with extra focus on networks
- Learn the fact tables; most questions test one fact or one line of code
---
## What to expect

The technical test is reported to have two MCQ parts: **programming** and **computer science fundamentals**, along with Automata Fix and coding. The questions below are written in the Tech Mahindra style for practice. Python outputs were checked by running the code; C and Java outputs follow the language rules explained with each answer.

## Programming

| Fact | Answer |
| --- | --- |
| `sizeof(int)` on most modern systems | 4 bytes |
| Escape sequence for a new line | `\n` |
| C function to read a string with spaces safely | `fgets` |
| Java entry point | `public static void main(String[] args)` |
| Java: a class can extend | One class (and implement many interfaces) |
| Python: function to get input | `input()` (always returns a string) |
| Python block structure | Indentation |

**Q1.** What does this C code print? `printf("%d", 10 % 4 * 3);`

**Answer: 6.** `%` and `*` have the same precedence and run left to right: 10 % 4 = 2, then 2 × 3 = 6.

**Q2.** What does this C code print?
`int a = 5, b = 10; a = a + b; b = a - b; a = a - b; printf("%d %d", a, b);`

**Answer: 10 5.** This swaps two numbers without a third variable.

**Q3.** What does this Java code print? `System.out.println(5 / 2 + " " + 5 / 2.0);`

**Answer: `2 2.5`.** Integer division gives 2; dividing by a double gives 2.5.

**Q4.** What does this Python code print? `print(len("Tech Mahindra"))`

**Answer: 13.** The space counts as a character.

**Q5.** What does this Python code print? `print([x * x for x in range(4)])`

**Answer: `[0, 1, 4, 9]`.**

**Q6.** Which keyword is used to stop a loop early in C, Java and Python? (a) exit (b) stop (c) break (d) return

**Answer: (c) break.**

**Q7.** Which concept allows the same method name with different parameters? (a) overriding (b) overloading (c) inheritance

**Answer: (b) overloading.**

**Q8.** Which access modifier makes a member visible only inside its own class in Java? (a) public (b) protected (c) private

**Answer: (c) private.**

**Q9.** Which data structure is used for recursion internally? (a) queue (b) stack (c) heap

**Answer: (b) stack** (the call stack).

**Q10.** What is the time complexity of searching in an unsorted array? (a) O(1) (b) O(log n) (c) O(n)

**Answer: (c) O(n).**

**Q11.** In a singly linked list, what does the last node's next pointer hold?

**Answer: NULL** (`None` in Python).

## CS fundamentals

| Fact | Answer |
| --- | --- |
| OS that manages hardware and runs programs | Kernel is its core |
| Scheduling that gives each process a fixed time slice | Round robin |
| Converts domain names to IP addresses | DNS |
| Gives IP addresses automatically | DHCP |
| Email sending protocol | SMTP |
| File transfer protocol and port | FTP, ports 20 and 21 |
| IPv4 class C default subnet mask | 255.255.255.0 |
| Loopback address | 127.0.0.1 |

**Q12.** In which OSI layer do routers work? (a) data link (b) network (c) transport

**Answer: (b) network.**

**Q13.** Which is a private IP address? (a) 8.8.8.8 (b) 192.168.1.10 (c) 203.0.113.5

**Answer: (b) 192.168.1.10.** Private ranges are 10.x.x.x, 172.16 – 31.x.x and 192.168.x.x.

**Q14.** What does TCP's three-way handshake use? (a) SYN, SYN-ACK, ACK (b) GET, POST, PUT (c) HELLO, OK, BYE

**Answer: (a) SYN, SYN-ACK, ACK.**

**Q15.** Which SQL clause sorts the result? (a) GROUP BY (b) ORDER BY (c) SORT BY

**Answer: (b) ORDER BY.**

**Q16.** Which SQL command adds a new column to an existing table? (a) UPDATE (b) ALTER (c) INSERT

**Answer: (b) ALTER** (`ALTER TABLE t ADD column_name type;`).

**Q17.** Which join returns only matching rows from both tables? (a) LEFT JOIN (b) INNER JOIN (c) FULL JOIN

**Answer: (b) INNER JOIN.**

**Q18.** Which memory is the fastest? (a) RAM (b) cache (c) hard disk

**Answer: (b) cache.** From fastest to slowest: registers, cache, RAM, SSD, hard disk.

**Q19.** What is a deadlock?

**Answer:** Two or more processes waiting forever for resources held by each other.

**Q20.** Which full form is correct? (a) SQL = Structured Query Language (b) SQL = Simple Query Logic

**Answer: (a).**

:::tip
Tech Mahindra is a major telecom IT company. Networking questions on IP addresses, protocols, ports and the OSI model are worth extra revision.
:::

:::practice mock-interview
These topics also come up in the technical interview. Practise them in the Mock Interview Agent.
:::
