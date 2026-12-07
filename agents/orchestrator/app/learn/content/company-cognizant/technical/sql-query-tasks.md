---
title: Cognizant SQL query tasks
summary: Ten "write the query" tasks on a customers and orders database, of the kind reported in GenC Next and GenC Pro technical rounds, each with a solution and its real result.
takeaways:
- GenC Next and GenC Pro technical rounds are reported to include SQL tasks
- Practise writing full queries, not just recognising them in MCQs
- Joins, GROUP BY with HAVING, subqueries and CASE cover most tasks
---
## Why SQL matters for Cognizant

For the higher Cognizant tracks (**GenC Next** and **GenC Pro**), candidates report technical rounds that go beyond MCQs, including **writing SQL queries**. Even for GenC, SQL questions are common in the interview.

Try each task yourself before reading the solution. Every solution below was run on these tables, and the results are the real output.

## The tables

```sql
CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, city TEXT);
CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER, amount INTEGER, order_date TEXT);
INSERT INTO customers VALUES
  (1, 'Anu', 'Chennai'), (2, 'Bala', 'Pune'), (3, 'Chitra', 'Chennai'), (4, 'Dev', 'Kolkata');
INSERT INTO orders VALUES
  (101, 1, 1200, '2026-01-05'), (102, 1, 800, '2026-02-10'), (103, 2, 2500, '2026-02-15'),
  (104, 3, 400, '2026-03-01'), (105, 2, 1500, '2026-03-20'), (106, 1, 3000, '2026-03-25');
```

**customers**

| id | name | city |
| --- | --- | --- |
| 1 | Anu | Chennai |
| 2 | Bala | Pune |
| 3 | Chitra | Chennai |
| 4 | Dev | Kolkata |

**orders**

| id | customer_id | amount | order_date |
| --- | --- | --- | --- |
| 101 | 1 | 1,200 | 2026-01-05 |
| 102 | 1 | 800 | 2026-02-10 |
| 103 | 2 | 2,500 | 2026-02-15 |
| 104 | 3 | 400 | 2026-03-01 |
| 105 | 2 | 1,500 | 2026-03-20 |
| 106 | 1 | 3,000 | 2026-03-25 |

## The tasks

:::example Task 1
List the customers from Chennai.
:::

```sql
SELECT name
FROM customers
WHERE city = 'Chennai';
```

**Result:**

| name |
| --- |
| Anu |
| Chitra |

:::example Task 2
Show the total amount of all orders.
:::

```sql
SELECT SUM(amount) AS total
FROM orders;
```

**Result:**

| total |
| --- |
| 9,400 |

:::example Task 3
Show each customer's name and total spending, highest first.
:::

```sql
SELECT c.name, SUM(o.amount) AS spent
FROM customers c
JOIN orders o ON o.customer_id = c.id
GROUP BY c.id, c.name
ORDER BY spent DESC;
```

**Result:**

| name | spent |
| --- | --- |
| Anu | 5,000 |
| Bala | 4,000 |
| Chitra | 400 |

Join first, then group by customer. Dev has no orders, so he does not appear with an inner join.

:::example Task 4
Find customers who have never placed an order.
:::

```sql
SELECT c.name
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.id IS NULL;
```

**Result:**

| name |
| --- |
| Dev |

A LEFT JOIN keeps every customer; rows with no matching order have NULL in the order columns. An equivalent answer uses `WHERE c.id NOT IN (SELECT customer_id FROM orders)`.

:::example Task 5
Show customers who placed more than one order, with the number of orders.
:::

```sql
SELECT customer_id, COUNT(*) AS orders_placed
FROM orders
GROUP BY customer_id
HAVING COUNT(*) > 1;
```

**Result:**

| customer_id | orders_placed |
| --- | --- |
| 1 | 3 |
| 2 | 2 |

:::example Task 6
Show the number of orders and the revenue for each month.
:::

```sql
SELECT substr(order_date, 1, 7) AS month, COUNT(*) AS orders, SUM(amount) AS revenue
FROM orders
GROUP BY month
ORDER BY month;
```

**Result:**

| month | orders | revenue |
| --- | --- | --- |
| 2026-01 | 1 | 1,200 |
| 2026-02 | 2 | 3,300 |
| 2026-03 | 3 | 4,900 |

`substr(date, 1, 7)` takes the year and month in SQLite. In MySQL you would use `DATE_FORMAT(order_date, '%Y-%m')`.

:::example Task 7
Show the largest single order and the customer who placed it.
:::

```sql
SELECT c.name, o.amount
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE o.amount = (SELECT MAX(amount) FROM orders);
```

**Result:**

| name | amount |
| --- | --- |
| Anu | 3,000 |

Using a subquery for the maximum also returns every customer tied for the top amount.

:::example Task 8
Show orders larger than the average order amount.
:::

```sql
SELECT id, amount
FROM orders
WHERE amount > (SELECT AVG(amount) FROM orders)
ORDER BY amount DESC;
```

**Result:**

| id | amount |
| --- | --- |
| 106 | 3,000 |
| 103 | 2,500 |

The average here is 1,566.67.

:::example Task 9
Show the number of customers in each city, including cities with one customer.
:::

```sql
SELECT city, COUNT(*) AS customers
FROM customers
GROUP BY city
ORDER BY customers DESC, city;
```

**Result:**

| city | customers |
| --- | --- |
| Chennai | 2 |
| Kolkata | 1 |
| Pune | 1 |

:::example Task 10
Label each order as 'High' (2,000 or more), 'Medium' (1,000 – 1,999) or 'Low'.
:::

```sql
SELECT id, amount,
       CASE WHEN amount >= 2000 THEN 'High'
            WHEN amount >= 1000 THEN 'Medium'
            ELSE 'Low' END AS category
FROM orders;
```

**Result:**

| id | amount | category |
| --- | --- | --- |
| 101 | 1,200 | Medium |
| 102 | 800 | Low |
| 103 | 2,500 | High |
| 104 | 400 | Low |
| 105 | 1,500 | Medium |
| 106 | 3,000 | High |

`CASE` is checked from top to bottom, so the order of the conditions matters.

:::tip
Write SQL keywords in capitals and put each clause on its own line, as above. It makes your query easier for the interviewer (and you) to check.
:::

:::practice mock-interview
Practise explaining SQL queries aloud in the Mock Interview Agent.
:::
