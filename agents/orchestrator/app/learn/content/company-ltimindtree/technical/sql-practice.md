---
title: SQL practice for LTM
summary: Fifteen SQL queries on two small tables, from filtering and sorting to joins, subqueries, self joins and window functions, each shown with its real result.
takeaways:
- SQL appears in the LTM online test and in almost every technical interview
- Know WHERE versus HAVING, INNER versus LEFT JOIN, and the second-highest-salary query
- Practise on paper: write the query, then predict the result before checking
---
## The sample tables

Every query below was run on these two tables, and the results shown are the real output.

```sql
CREATE TABLE departments (id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT, dept_id INTEGER, salary INTEGER, manager_id INTEGER);
INSERT INTO departments VALUES (1, 'Engineering'), (2, 'Sales'), (3, 'HR'), (4, 'Legal');
INSERT INTO employees VALUES
  (1, 'Asha', 1, 90000, NULL),
  (2, 'Ravi', 1, 70000, 1),
  (3, 'Meena', 1, 70000, 1),
  (4, 'Karan', 2, 60000, 1),
  (5, 'Divya', 2, 45000, 4),
  (6, 'Arjun', 3, 50000, 1),
  (7, 'Sneha', NULL, 40000, 1);
```

**departments**

| id | name |
| --- | --- |
| 1 | Engineering |
| 2 | Sales |
| 3 | HR |
| 4 | Legal |

**employees**

| id | name | dept_id | salary | manager_id |
| --- | --- | --- | --- | --- |
| 1 | Asha | 1 | 90,000 | NULL |
| 2 | Ravi | 1 | 70,000 | 1 |
| 3 | Meena | 1 | 70,000 | 1 |
| 4 | Karan | 2 | 60,000 | 1 |
| 5 | Divya | 2 | 45,000 | 4 |
| 6 | Arjun | 3 | 50,000 | 1 |
| 7 | Sneha | NULL | 40,000 | 1 |

:::tip
Cover the result under each query and predict it first. Then check. This is exactly how SQL questions are asked in tests and interviews. (Without `ORDER BY`, other databases may return rows in a different order; the rows themselves will be the same.)
:::

## The queries

### 1. All employees earning more than 60,000

```sql
SELECT name, salary
FROM employees
WHERE salary > 60000;
```

**Result:**

| name | salary |
| --- | --- |
| Asha | 90,000 |
| Ravi | 70,000 |
| Meena | 70,000 |

`WHERE` filters rows before anything else happens.

### 2. Sort by salary, highest first, then by name

```sql
SELECT name, salary
FROM employees
ORDER BY salary DESC, name;
```

**Result:**

| name | salary |
| --- | --- |
| Asha | 90,000 |
| Meena | 70,000 |
| Ravi | 70,000 |
| Karan | 60,000 |
| Arjun | 50,000 |
| Divya | 45,000 |
| Sneha | 40,000 |

The second sort key breaks ties: Meena and Ravi both earn 70,000.

### 3. Names starting with A

```sql
SELECT name
FROM employees
WHERE name LIKE 'A%';
```

**Result:**

| name |
| --- |
| Asha |
| Arjun |

`%` matches any number of characters; `_` matches exactly one.

### 4. Employees with no department

```sql
SELECT name
FROM employees
WHERE dept_id IS NULL;
```

**Result:**

| name |
| --- |
| Sneha |

Use `IS NULL`, never `= NULL`; a comparison with NULL is never true.

### 5. Number of employees and average salary per department

```sql
SELECT dept_id, COUNT(*) AS staff, AVG(salary) AS avg_salary
FROM employees
WHERE dept_id IS NOT NULL
GROUP BY dept_id;
```

**Result:**

| dept_id | staff | avg_salary |
| --- | --- | --- |
| 1 | 3 | 76,666.7 |
| 2 | 2 | 52,500 |
| 3 | 1 | 50,000 |

`GROUP BY` makes one row per department, and aggregates work on each group.

### 6. Departments with more than one employee

```sql
SELECT dept_id, COUNT(*) AS staff
FROM employees
GROUP BY dept_id
HAVING COUNT(*) > 1;
```

**Result:**

| dept_id | staff |
| --- | --- |
| 1 | 3 |
| 2 | 2 |

`HAVING` filters **groups**; `WHERE` cannot use `COUNT(*)`.

### 7. Employee names with their department names (INNER JOIN)

```sql
SELECT e.name, d.name AS department
FROM employees e
JOIN departments d ON e.dept_id = d.id;
```

**Result:**

| name | department |
| --- | --- |
| Asha | Engineering |
| Ravi | Engineering |
| Meena | Engineering |
| Karan | Sales |
| Divya | Sales |
| Arjun | HR |

Sneha has no department, so an inner join leaves her out.

### 8. Every department, even with no employees (LEFT JOIN)

```sql
SELECT d.name AS department, COUNT(e.id) AS staff
FROM departments d
LEFT JOIN employees e ON e.dept_id = d.id
GROUP BY d.id, d.name;
```

**Result:**

| department | staff |
| --- | --- |
| Engineering | 3 |
| Sales | 2 |
| HR | 1 |
| Legal | 0 |

Legal has no employees but still appears with 0. `COUNT(e.id)` counts only matched rows; `COUNT(*)` would give 1.

### 9. Highest salary

```sql
SELECT MAX(salary) AS highest
FROM employees;
```

**Result:**

| highest |
| --- |
| 90,000 |

### 10. Second highest salary

```sql
SELECT MAX(salary) AS second_highest
FROM employees
WHERE salary < (SELECT MAX(salary) FROM employees);
```

**Result:**

| second_highest |
| --- |
| 70,000 |

The most-asked SQL interview question. The inner query finds the top salary; the outer query finds the largest below it.

### 11. Third highest distinct salary

```sql
SELECT DISTINCT salary
FROM employees
ORDER BY salary DESC
LIMIT 1 OFFSET 2;
```

**Result:**

| salary |
| --- |
| 60,000 |

`DISTINCT` matters: without it, the two 70,000 salaries would count as two places.

### 12. Employees earning more than their department's average

```sql
SELECT e.name, e.salary
FROM employees e
WHERE e.salary > (SELECT AVG(salary) FROM employees WHERE dept_id = e.dept_id);
```

**Result:**

| name | salary |
| --- | --- |
| Asha | 90,000 |
| Karan | 60,000 |

A **correlated subquery**: the inner query runs for each employee's own department.

### 13. Each employee with their manager's name (self join)

```sql
SELECT e.name AS employee, m.name AS manager
FROM employees e
LEFT JOIN employees m ON e.manager_id = m.id;
```

**Result:**

| employee | manager |
| --- | --- |
| Asha | NULL |
| Ravi | Asha |
| Meena | Asha |
| Karan | Asha |
| Divya | Karan |
| Arjun | Asha |
| Sneha | Asha |

The same table is joined to itself with two aliases. Asha has no manager, so a LEFT JOIN keeps her with NULL.

### 14. Salaries that appear more than once

```sql
SELECT salary, COUNT(*) AS times
FROM employees
GROUP BY salary
HAVING COUNT(*) > 1;
```

**Result:**

| salary | times |
| --- | --- |
| 70,000 | 2 |

The same pattern finds duplicate emails, phone numbers or usernames.

### 15. Rank salaries within each department (window function)

```sql
SELECT name, dept_id, salary,
       DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) AS rnk
FROM employees
WHERE dept_id IS NOT NULL;
```

**Result:**

| name | dept_id | salary | rnk |
| --- | --- | --- | --- |
| Asha | 1 | 90,000 | 1 |
| Ravi | 1 | 70,000 | 2 |
| Meena | 1 | 70,000 | 2 |
| Karan | 2 | 60,000 | 1 |
| Divya | 2 | 45,000 | 2 |
| Arjun | 3 | 50,000 | 1 |

`DENSE_RANK` gives equal salaries the same rank with no gaps: Ravi and Meena are both 2.

## Order in which SQL runs a query

:::remember
FROM → JOIN → WHERE → GROUP BY → HAVING → SELECT → ORDER BY → LIMIT

This is why you cannot use a column alias from SELECT inside WHERE, and why aggregates such as `COUNT(*)` belong in HAVING, not WHERE.
:::

:::practice mock-interview
Practise answering SQL questions aloud in the Mock Interview Agent.
:::
