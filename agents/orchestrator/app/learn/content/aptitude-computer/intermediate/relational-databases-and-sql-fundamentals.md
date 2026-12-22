---
title: Relational databases and SQL fundamentals
agent_category: Computer Fundamentals
agent_topic:
- Relational Databases
- SQL Fundamentals
summary: Tables, keys and relationships, SQL command groups (DDL, DML, DCL, TCL), and the core SELECT queries with WHERE, ORDER BY, GROUP BY, HAVING and aggregate functions.
takeaways:
- DDL defines structure (CREATE, ALTER, DROP); DML changes data (INSERT, UPDATE, DELETE)
- WHERE filters rows before grouping; HAVING filters groups after
- Clause order: SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT
---
## Relational model

| Key | Meaning |
| --- | --- |
| Super key | any set of columns that identifies a row uniquely |
| Candidate key | a minimal super key |
| Primary key | the chosen candidate key; unique and not null |
| Foreign key | refers to a primary key in another table |
| Composite key | a key made of two or more columns |

Relationships: **one-to-one** (person – passport), **one-to-many** (department – employees), **many-to-many** (students – courses, through a joining table).

## SQL command groups

| Group | Commands |
| --- | --- |
| DDL | CREATE, ALTER, DROP, TRUNCATE |
| DML | INSERT, UPDATE, DELETE |
| DQL | SELECT |
| DCL | GRANT, REVOKE |
| TCL | COMMIT, ROLLBACK, SAVEPOINT |

## Core queries

Table **employees**(id, name, dept, salary).

```sql
-- employees in IT earning over 50,000, highest first
SELECT name, salary
FROM employees
WHERE dept = 'IT' AND salary > 50000
ORDER BY salary DESC;

-- average salary per department, only departments with more than 5 people
SELECT dept, COUNT(*) AS people, AVG(salary) AS avg_salary
FROM employees
GROUP BY dept
HAVING COUNT(*) > 5;
```

| Aggregate | Returns |
| --- | --- |
| COUNT(*) | number of rows |
| SUM(col) | total |
| AVG(col) | average |
| MIN / MAX | smallest / largest |

:::example Second-highest salary
```sql
SELECT MAX(salary) FROM employees
WHERE salary < (SELECT MAX(salary) FROM employees);
```
:::

:::warning
DELETE removes rows and can be rolled back; TRUNCATE removes all rows quickly (usually no rollback); DROP removes the whole table.
:::

## Practice

**Q1.** Which clause filters groups? **Answer: HAVING.**

**Q2.** Is GRANT DDL, DML or DCL? **Answer: DCL.**

**Q3.** Write a query for the number of employees in each department. **Answer:** SELECT dept, COUNT(*) FROM employees GROUP BY dept;

:::practice aptitude
Practise SQL and database questions in the Aptitude Trainer.
:::
