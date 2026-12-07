---
title: LTM systems MCQs
summary: The OS, DBMS, networking, cloud and software engineering questions of the LTM (LTIMindtree) computer science section, with fact tables and explanations.
takeaways:
- OS, DBMS and networking facts are quick marks if you revise them
- Cloud and software engineering basics match LTM's main services
- Read every question for "not" and "except"
---
The questions below are written in the LTM style for practice. For SQL queries, see the **SQL practice** lesson.

## Operating systems

| Fact | Answer |
| --- | --- |
| Program in execution | Process |
| Lightweight unit inside a process | Thread |
| Switching the CPU from one process to another | Context switch |
| Using disk as extra memory | Virtual memory |
| Excessive paging | Thrashing |
| Prevents two processes entering a critical section together | Mutex / semaphore |

**Q1.** Which scheduling algorithm gives the minimum average waiting time? (a) FCFS (b) SJF (c) round robin

**Answer: (b) SJF** (shortest job first), though it can starve long jobs.

**Q2.** Which is **not** a condition for deadlock? (a) mutual exclusion (b) hold and wait (c) preemption (d) circular wait

**Answer: (c) preemption.** The condition is **no** preemption.

**Q3.** What is a zombie process?

**Answer:** A process that has finished but still has an entry in the process table because its parent has not read its exit status.

## DBMS

| Fact | Answer |
| --- | --- |
| 1NF | Atomic values, no repeating groups |
| 2NF | 1NF + no partial dependency on a composite key |
| 3NF | 2NF + no transitive dependency |
| Remove duplicates in a query | `DISTINCT` |
| Undo uncommitted changes | `ROLLBACK` |
| Speeds up searches | Index |

**Q4.** Which normal form removes partial dependency? (a) 1NF (b) 2NF (c) 3NF

**Answer: (b) 2NF.**

**Q5.** Which is a NoSQL database? (a) MySQL (b) MongoDB (c) Oracle Database

**Answer: (b) MongoDB.**

**Q6.** What does "Isolation" in ACID mean?

**Answer:** Transactions running at the same time do not see each other's incomplete changes.

**Q7.** Which command removes all rows but keeps the table structure, quickly? (a) DELETE (b) TRUNCATE (c) DROP

**Answer: (b) TRUNCATE.**

## Computer networks

| Fact | Answer |
| --- | --- |
| HTTP status 200 / 404 / 500 | OK / Not Found / Internal Server Error |
| Secure remote login | SSH (port 22) |
| Converts names to IPs | DNS (port 53) |
| Reliable, ordered transport | TCP |
| Fast, connectionless transport | UDP |
| Layer of IP addresses | Network layer |

**Q8.** What does HTTP status code 404 mean?

**Answer:** The requested resource was **not found** on the server.

**Q9.** Which protocol is used to securely log in to a remote server? (a) Telnet (b) SSH (c) FTP

**Answer: (b) SSH.** Telnet sends data, including passwords, unencrypted.

**Q10.** Which device connects two different networks? (a) hub (b) switch (c) router

**Answer: (c) router.**

## Cloud and software engineering

| Fact | Answer |
| --- | --- |
| IaaS / PaaS / SaaS example | AWS EC2 / Heroku or App Engine / Gmail |
| Running many isolated apps on one OS | Containers (Docker) |
| Managing many containers | Kubernetes |
| Automatic build, test and deploy | CI/CD |
| API | Application Programming Interface |

**Q11.** Which is an example of SaaS? (a) AWS EC2 (b) Google Docs (c) a virtual machine

**Answer: (b) Google Docs.**

**Q12.** What is the full form of API?

**Answer:** **Application Programming Interface**: a defined way for programs to talk to each other.

**Q13.** In which model are all phases completed one after another, with no going back? (a) Agile (b) Waterfall (c) Spiral

**Answer: (b) Waterfall.**

**Q14.** Which testing checks that new changes have not broken existing features? (a) unit (b) regression (c) smoke

**Answer: (b) regression testing.**

:::warning
Questions often contain "**not**" or "**except**". Read each question twice before choosing.
:::

:::practice mock-interview
Practise explaining OS, DBMS, networking and cloud answers in the Mock Interview Agent.
:::
