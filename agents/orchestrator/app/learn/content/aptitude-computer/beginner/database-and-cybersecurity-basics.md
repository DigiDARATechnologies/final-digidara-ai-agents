---
title: Database and cybersecurity basics
agent_category: Computer Fundamentals
agent_topic:
- Database Basics
- Cybersecurity Basics
summary: What a database and DBMS are, tables, rows and keys, plus the basics of staying safe online — threats such as malware and phishing and the defences against them.
takeaways:
- A DBMS stores data in an organised way and lets many users query it safely
- A primary key uniquely identifies each row
- Security rests on CIA: confidentiality, integrity, availability
---
## Database basics

| Term | Meaning |
| --- | --- |
| Database | organised collection of data |
| DBMS | software to manage it (MySQL, PostgreSQL, Oracle, MongoDB) |
| Table (relation) | data in rows and columns |
| Row (tuple, record) | one item, e.g. one student |
| Column (attribute, field) | one property, e.g. name |
| Primary key | uniquely identifies each row |
| Foreign key | refers to a primary key in another table |

| Type | Stores data as | Example |
| --- | --- | --- |
| Relational (SQL) | tables | MySQL, PostgreSQL |
| Document (NoSQL) | JSON documents | MongoDB |
| Key-value | key → value pairs | Redis |
| Graph | nodes and edges | Neo4j |

:::example Pick a primary key
A Students table has name, roll number, city and phone. Best primary key? **Answer: roll number** — names and cities repeat, and phones can change.
:::

## Cybersecurity basics

:::remember
**CIA triad**: Confidentiality (only the right people see data), Integrity (data is not altered), Availability (systems work when needed).
:::

| Threat | What it does |
| --- | --- |
| Virus | attaches to files and spreads when they run |
| Worm | spreads by itself across networks |
| Trojan | looks useful but hides harmful code |
| Ransomware | encrypts files and demands payment |
| Spyware / keylogger | secretly records activity or keystrokes |
| Phishing | fake emails or sites that steal passwords |
| DoS / DDoS | floods a service so real users cannot reach it |

| Defence | Protects against |
| --- | --- |
| Strong, unique passwords + 2FA | stolen passwords |
| Updates and patches | known software flaws |
| Antivirus | malware |
| Firewall | unwanted network traffic |
| Backups | ransomware, hardware failure |
| Checking links and senders | phishing |

## Practice

**Q1.** Malware that spreads without user action? **Answer: Worm.**

**Q2.** Which CIA property does a DDoS attack target? **Answer: Availability.**

**Q3.** What links two tables in a relational database? **Answer: A foreign key.**

:::practice aptitude
Practise computer fundamentals in the Aptitude Trainer.
:::
