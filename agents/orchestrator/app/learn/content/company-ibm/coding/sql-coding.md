---
title: IBM SQL coding questions
summary: Ten SQL tasks of the kind reported in IBM's HackerRank coding test and technical interviews, on an employees and departments database, each with a solution and its real result.
takeaways:
- IBM's coding test is reported to sometimes include a SQL query alongside programming problems
- Self joins, GROUP BY with HAVING and window functions such as DENSE_RANK come up often
- Practise writing complete queries that run, not just recognising them
---
## Why SQL matters for IBM

IBM's coding assessment is reported to run on **HackerRank**, and candidates report that some tests include a **SQL query** question alongside the programming problems. SQL is also a favourite topic in the technical interview.

Try each task yourself before reading the solution. Every solution below was run on these tables, and the results are the real output.

## The tables

```sql
CREATE TABLE departments (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT, email TEXT, dept_id INTEGER,
                        salary INTEGER, manager_id INTEGER, hire_date TEXT);
INSERT INTO departments VALUES (1, 'Cloud'), (2, 'Data'), (3, 'AI'), (4, 'Security');
INSERT INTO employees VALUES
  (1, 'Arjun', 'arjun@example.com', 1, 90000, NULL, '2021-04-01'),
  (2, 'Isha',  'isha@example.com',  1, 65000, 1,    '2024-07-15'),
  (3, 'Kiran', 'kiran@example.com', 1, 95000, 1,    '2025-01-10'),
  (4, 'Uma',   'uma@example.com',   2, 70000, NULL, '2022-09-01'),
  (5, 'Ravi',  'ravi@example.com',  2, 58000, 4,    '2025-06-20'),
  (6, 'Esha',  'esha@example.com',  2, 72000, 4,    '2025-11-03'),
  (7, 'Neel',  'isha@example.com',  3, 65000, 1,    '2023-03-12');
```

**departments:** 1 Cloud, 2 Data, 3 AI, 4 Security (Security has no employees yet).

**employees**

| id | name | email | dept_id | salary | manager_id | hire_date |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Arjun | arjun@example.com | 1 | 90,000 | NULL | 2021-04-01 |
| 2 | Isha | isha@example.com | 1 | 65,000 | 1 | 2024-07-15 |
| 3 | Kiran | kiran@example.com | 1 | 95,000 | 1 | 2025-01-10 |
| 4 | Uma | uma@example.com | 2 | 70,000 | NULL | 2022-09-01 |
| 5 | Ravi | ravi@example.com | 2 | 58,000 | 4 | 2025-06-20 |
| 6 | Esha | esha@example.com | 2 | 72,000 | 4 | 2025-11-03 |
| 7 | Neel | isha@example.com | 3 | 65,000 | 1 | 2023-03-12 |

## The tasks

:::example Task 1
List the employees whose names start with a vowel, in alphabetical order.
:::

```sql
SELECT name
FROM employees
WHERE LOWER(SUBSTR(name, 1, 1)) IN ('a', 'e', 'i', 'o', 'u')
ORDER BY name;
```

**Result:**

| name |
| --- |
| Arjun |
| Esha |
| Isha |
| Uma |

HackerRank-style tests love string filters like this. In MySQL you can also write `WHERE name REGEXP '^[AEIOUaeiou]'`.

:::example Task 2
Find the second highest salary.
:::

```sql
SELECT MAX(salary) AS second_highest
FROM employees
WHERE salary < (SELECT MAX(salary) FROM employees);
```

**Result:**

| second_highest |
| --- |
| 90,000 |

This works even when several people share the top salary.

:::example Task 3
Find the third highest distinct salary.
:::

```sql
SELECT DISTINCT salary
FROM employees
ORDER BY salary DESC
LIMIT 1 OFFSET 2;
```

**Result:**

| salary |
| --- |
| 72,000 |

`OFFSET 2` skips the two highest distinct values. `DISTINCT` matters: Isha and Neel both earn 65,000.

:::example Task 4
Show every department with its number of employees and average salary, including departments with no employees.
:::

```sql
SELECT d.name, COUNT(e.id) AS employees, ROUND(AVG(e.salary)) AS avg_salary
FROM departments d
LEFT JOIN employees e ON e.dept_id = d.id
GROUP BY d.id, d.name
ORDER BY d.id;
```

**Result:**

| name | employees | avg_salary |
| --- | --- | --- |
| Cloud | 3 | 83,333 |
| Data | 3 | 66,667 |
| AI | 1 | 65,000 |
| Security | 0 | NULL |

`COUNT(e.id)` counts only matching employees, so Security shows 0. `COUNT(*)` would wrongly show 1.

:::example Task 5
Find employees who earn more than their manager.
:::

```sql
SELECT e.name AS employee, e.salary, m.name AS manager, m.salary AS manager_salary
FROM employees e
JOIN employees m ON e.manager_id = m.id
WHERE e.salary > m.salary;
```

**Result:**

| employee | salary | manager | manager_salary |
| --- | --- | --- | --- |
| Kiran | 95,000 | Arjun | 90,000 |
| Esha | 72,000 | Uma | 70,000 |

A **self join**: the same table is used twice, once for employees (e) and once for managers (m).

:::example Task 6
Show the departments whose average salary is above 70,000.
:::

```sql
SELECT d.name, ROUND(AVG(e.salary)) AS avg_salary
FROM employees e
JOIN departments d ON d.id = e.dept_id
GROUP BY d.id, d.name
HAVING AVG(e.salary) > 70000;
```

**Result:**

| name | avg_salary |
| --- | --- |
| Cloud | 83,333 |

Data's average is 66,667 and AI's is 65,000, so only Cloud qualifies.

:::example Task 7
Find email addresses used by more than one employee.
:::

```sql
SELECT email, COUNT(*) AS times_used
FROM employees
GROUP BY email
HAVING COUNT(*) > 1;
```

**Result:**

| email | times_used |
| --- | --- |
| isha@example.com | 2 |

A classic data-quality question: Neel's record has Isha's email.

:::example Task 8
List employees hired in 2025, oldest hire first.
:::

```sql
SELECT name, hire_date
FROM employees
WHERE hire_date BETWEEN '2025-01-01' AND '2025-12-31'
ORDER BY hire_date;
```

**Result:**

| name | hire_date |
| --- | --- |
| Kiran | 2025-01-10 |
| Ravi | 2025-06-20 |
| Esha | 2025-11-03 |

Dates stored as `YYYY-MM-DD` text sort correctly. In MySQL you could write `WHERE YEAR(hire_date) = 2025`.

:::example Task 9
Show the top 2 earners in each department.
:::

```sql
SELECT dept, name, salary
FROM (
  SELECT d.name AS dept, e.name, e.salary,
         DENSE_RANK() OVER (PARTITION BY e.dept_id ORDER BY e.salary DESC) AS rnk
  FROM employees e
  JOIN departments d ON d.id = e.dept_id
) ranked
WHERE rnk <= 2
ORDER BY dept, salary DESC;
```

**Result:**

| dept | name | salary |
| --- | --- | --- |
| AI | Neel | 65,000 |
| Cloud | Kiran | 95,000 |
| Cloud | Arjun | 90,000 |
| Data | Esha | 72,000 |
| Data | Uma | 70,000 |

`DENSE_RANK()` restarts for each department because of `PARTITION BY`. AI has only one employee, so it shows one row.

:::example Task 10
Show a running total of salaries in order of hire date.
:::

```sql
SELECT name, hire_date, salary,
       SUM(salary) OVER (ORDER BY hire_date) AS running_total
FROM employees
ORDER BY hire_date;
```

**Result:**

| name | hire_date | salary | running_total |
| --- | --- | --- | --- |
| Arjun | 2021-04-01 | 90,000 | 90,000 |
| Uma | 2022-09-01 | 70,000 | 160,000 |
| Neel | 2023-03-12 | 65,000 | 225,000 |
| Isha | 2024-07-15 | 65,000 | 290,000 |
| Kiran | 2025-01-10 | 95,000 | 385,000 |
| Ravi | 2025-06-20 | 58,000 | 443,000 |
| Esha | 2025-11-03 | 72,000 | 515,000 |

A window `SUM` with `ORDER BY` adds each row to the total of the rows before it.

:::tip
On HackerRank, read the expected output format carefully: column order, sorting and whether duplicates should appear. A correct query with the wrong order of rows can fail the test.
:::

:::interview
A common follow-up: "What is the difference between RANK, DENSE_RANK and ROW_NUMBER?" For salaries 95, 90, 90, 80: ROW_NUMBER gives 1, 2, 3, 4; RANK gives 1, 2, 2, 4; DENSE_RANK gives 1, 2, 2, 3.
:::

:::practice leetcode focus=sql
Practise more query problems in Coding Practice.
:::
