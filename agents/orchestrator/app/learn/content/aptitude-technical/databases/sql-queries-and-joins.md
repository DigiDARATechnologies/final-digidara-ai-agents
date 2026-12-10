---
title: SQL queries, joins and window functions
summary: INNER, LEFT, RIGHT, FULL, CROSS and self joins with worked results, subqueries, and advanced SQL — window functions, CTEs, ranking and classic interview queries.
agent_category: Technical Aptitude
agent_topic:
- SQL Queries & Joins
- Advanced SQL Queries & Joins
takeaways:
- INNER JOIN keeps matching rows only; LEFT JOIN keeps every row of the left table
- Rows with no match get NULLs in the other table's columns
- Window functions (ROW_NUMBER, RANK, SUM OVER) compute per row without collapsing groups
---
## Sample tables

**employees**

| id | name | dept_id | manager_id | salary |
| --- | --- | --- | --- | --- |
| 1 | Asha | 10 | NULL | 90000 |
| 2 | Ravi | 10 | 1 | 60000 |
| 3 | Meena | 20 | 1 | 70000 |
| 4 | John | NULL | 2 | 40000 |

**departments**

| id | name |
| --- | --- |
| 10 | IT |
| 20 | HR |
| 30 | Sales |

## Joins

| Join | Rows returned here |
| --- | --- |
| INNER | Asha, Ravi, Meena (3 rows) |
| LEFT (employees left) | the 3 above + John with NULL department (4 rows) |
| RIGHT (departments right) | the 3 matches + Sales with NULL employee (4 rows) |
| FULL OUTER | all of the above: 5 rows |
| CROSS | every pair: 4 × 3 = 12 rows |

```sql
-- employees with their department name, including those without one
SELECT e.name, d.name AS dept
FROM employees e
LEFT JOIN departments d ON e.dept_id = d.id;

-- self join: each employee with their manager
SELECT e.name, m.name AS manager
FROM employees e
LEFT JOIN employees m ON e.manager_id = m.id;

-- departments with no employees
SELECT d.name
FROM departments d
LEFT JOIN employees e ON e.dept_id = d.id
WHERE e.id IS NULL;          -- Sales
```

## Subqueries

```sql
-- employees earning above the company average
SELECT name FROM employees
WHERE salary > (SELECT AVG(salary) FROM employees);   -- average 65000 → Asha, Meena
```

## Advanced SQL

```sql
-- rank employees by salary within each department
SELECT name, dept_id, salary,
       RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) AS rnk
FROM employees;

-- Nth highest salary (here the 2nd) with a CTE
WITH ranked AS (
  SELECT salary, DENSE_RANK() OVER (ORDER BY salary DESC) AS r
  FROM employees
)
SELECT DISTINCT salary FROM ranked WHERE r = 2;       -- 70000
```

| Function | Ties 100, 100, 90 give |
| --- | --- |
| ROW_NUMBER | 1, 2, 3 |
| RANK | 1, 1, 3 |
| DENSE_RANK | 1, 1, 2 |

Other tools: `LAG`/`LEAD` (previous or next row), running totals with `SUM(...) OVER (ORDER BY ...)`, `CASE WHEN` for conditional columns, `UNION` (removes duplicates) vs `UNION ALL` (keeps them).

:::warning
`WHERE col = NULL` never matches. Use `IS NULL`. And `COUNT(col)` skips NULLs while `COUNT(*)` counts every row.
:::

## Practice

**Q1.** Rows from employees INNER JOIN departments above? **Answer: 3.**

**Q2.** Who is Ravi's manager? **Answer: Asha.**

**Q3.** DENSE_RANK of 80 in salaries 90, 90, 80? **Answer: 2.**

:::practice leetcode
Practise SQL problems with the coding agent.
:::
