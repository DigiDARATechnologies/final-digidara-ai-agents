---
title: HCLTech CS fundamentals MCQs
summary: The operating system, DBMS, SQL and networking multiple-choice questions of the HCLTech technical section, with fact tables and explanations.
takeaways:
- OS, DBMS and networking basics are easy marks if you learn the facts
- SQL questions test commands, keys, clauses and normal forms
- Networking questions test layers, protocols, ports and devices
---
The questions below are written in the HCLTech style for practice.

## Operating systems

| Fact | Answer |
| --- | --- |
| Core part of the OS | Kernel |
| Conditions needed for deadlock | 4: mutual exclusion, hold and wait, no preemption, circular wait |
| Banker's algorithm | Deadlock **avoidance** |
| Semaphore | Process synchronisation |
| Round robin scheduling | Uses a fixed time quantum |
| Thrashing | The system spends more time paging than working |
| Belady's anomaly | Happens with FIFO page replacement |

**Q1.** Which is **not** an operating system? (a) Windows (b) Linux (c) Oracle Database (d) macOS

**Answer: (c) Oracle Database.**

**Q2.** Which scheduling algorithm can cause starvation? (a) FCFS (b) Round robin (c) Priority scheduling

**Answer: (c) Priority scheduling.** Low-priority processes may wait forever; ageing fixes this.

**Q3.** What is a page fault?

**Answer:** When a program needs a page that is not in RAM, so the OS must load it from disk.

**Q4.** What is the difference between a process and a thread?

**Answer:** A process has its own memory; threads inside a process share its memory.

## DBMS and SQL

| Fact | Answer |
| --- | --- |
| ACID | Atomicity, Consistency, Isolation, Durability |
| Key that cannot be NULL | Primary key |
| Remove a whole table | `DROP` |
| Give or take access | `GRANT` / `REVOKE` |
| Filter groups | `HAVING` |
| Removes transitive dependency | 3NF |
| Entity in an ER diagram | Rectangle (attribute: ellipse, relationship: diamond) |

**Q5.** Which is **not** an aggregate function? (a) COUNT (b) SUM (c) AVG (d) UPPER

**Answer: (d) UPPER.** It changes text; it does not summarise rows.

**Q6.** `SELECT * FROM students WHERE name LIKE 'A%';` returns:

**Answer:** students whose names **start with A**. `%` matches any number of characters; `_` matches exactly one.

**Q7.** Which command can be rolled back? (a) DELETE (b) TRUNCATE (c) DROP

**Answer: (a) DELETE** (inside a transaction). TRUNCATE and DROP are DDL and usually cannot be rolled back.

**Q8.** Which SQL statement counts students in each department?

**Answer:** `SELECT dept, COUNT(*) FROM students GROUP BY dept;`

**Q9.** A table where every non-key column depends on the whole primary key, and on nothing else, is in at least which normal form?

**Answer: 3NF.**

## Computer networks

| Fact | Answer |
| --- | --- |
| OSI layers / TCP-IP layers | 7 / 4 |
| Send email / receive email | SMTP / POP3 or IMAP |
| HTTP / HTTPS port | 80 / 443 |
| DNS | Converts domain names to IP addresses |
| IPv4 / IPv6 address size | 32 bits / 128 bits |
| `ping` uses | ICMP |
| Device that works at the network layer | Router (a switch works at the data link layer) |

**Q10.** Which protocol is connectionless? (a) TCP (b) UDP (c) FTP

**Answer: (b) UDP.**

**Q11.** In which topology are all devices connected to one central device? (a) bus (b) ring (c) star (d) mesh

**Answer: (c) star.**

**Q12.** Which layer of the OSI model handles routing? (a) data link (b) network (c) transport

**Answer: (b) network.**

**Q13.** Which protocol automatically gives IP addresses to devices? (a) DNS (b) DHCP (c) FTP

**Answer: (b) DHCP.**

**Q14.** What is a firewall?

**Answer:** A system that filters network traffic using rules, blocking unwanted access.

:::warning
Questions often use "**not**" or "**except**". Read the question twice before choosing; it is one of the most common reasons for losing easy marks.
:::

:::practice mock-interview
Practise explaining OS, DBMS and networking answers aloud in the Mock Interview Agent.
:::
