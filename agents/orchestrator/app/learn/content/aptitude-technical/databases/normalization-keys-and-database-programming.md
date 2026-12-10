---
title: Normalization, keys, ACID and database programming
summary: Keys and relationships, functional dependencies, normal forms 1NF to BCNF with an example, ACID properties, and database programming — views, stored procedures, triggers and safe queries from code.
agent_category: Technical Aptitude
agent_topic:
- Database Normalization
- Keys & Relationships
- ACID Properties
- Database Programming
takeaways:
- 1NF: atomic values; 2NF: no partial dependency; 3NF: no transitive dependency; BCNF: every determinant is a key
- Normalise to remove redundancy; denormalise carefully for read speed
- From application code, always use parameterised queries
---
## Keys and relationships

| Key | Example in Students(roll_no, email, name, dept) |
| --- | --- |
| Candidate keys | roll_no, email |
| Primary key | roll_no |
| Alternate key | email |
| Foreign key | dept → Departments(id) |

Relationships: 1–1, 1–many, many–many (needs a junction table, e.g. Enrolments(student_id, course_id)).

## Normal forms

Start: **Orders(order_id, customer, customer_city, product, price, qty)** with key (order_id, product).

| Form | Rule | Problem here | Fix |
| --- | --- | --- | --- |
| 1NF | atomic values, no repeating groups | a cell "pen, book" | one product per row |
| 2NF | no non-key column depends on part of the key | customer depends only on order_id; price only on product | Orders(order_id, customer), Products(product, price), OrderItems(order_id, product, qty) |
| 3NF | no non-key column depends on another non-key column | customer_city depends on customer | Customers(customer, city) |
| BCNF | every determinant is a candidate key | — | stricter form of 3NF |

:::remember
Anomalies that normalisation removes: **insertion** (cannot add a product without an order), **update** (city stored in many rows), **deletion** (deleting the last order loses the customer).
:::

## ACID

| Property | Promise |
| --- | --- |
| Atomicity | all steps or none |
| Consistency | constraints always hold |
| Isolation | concurrent transactions do not see each other's half-done work |
| Durability | committed data survives crashes |

## Database programming

| Object | Purpose |
| --- | --- |
| View | a saved query used like a table |
| Stored procedure | named block of SQL run on the server |
| Function | returns a value, usable inside queries |
| Trigger | runs automatically on INSERT, UPDATE or DELETE |
| Index | speeds up lookups |

```python
import sqlite3

conn = sqlite3.connect("shop.db")
cur = conn.cursor()
name = input("Customer: ")
# parameterised: safe from SQL injection
cur.execute("SELECT * FROM customers WHERE name = ?", (name,))
print(cur.fetchall())
conn.close()
```

:::warning
Never build SQL by joining strings with user input (`"... WHERE name = '" + name + "'"`). An input like `' OR '1'='1` would return every row.
:::

## Practice

**Q1.** A table where city depends on zip code, and zip code depends on the key. Which normal form does it break? **Answer: 3NF** (transitive dependency).

**Q2.** Which object runs automatically after an INSERT? **Answer: Trigger.**

**Q3.** Which ACID property is violated if a transfer debits A but crashes before crediting B, and the debit stays? **Answer: Atomicity.**

:::practice leetcode
Practise database problems with the coding agent.
:::
