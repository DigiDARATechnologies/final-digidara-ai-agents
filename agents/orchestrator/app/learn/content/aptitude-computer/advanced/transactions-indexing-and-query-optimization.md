---
title: Database transactions, indexing and query optimization
agent_category: Computer Fundamentals
agent_topic:
- Database Transactions
- Indexing & Query Optimization
summary: ACID properties, concurrency problems and isolation levels, locking, B-tree and hash indexes, and practical ways to make slow queries fast.
takeaways:
- ACID: Atomicity, Consistency, Isolation, Durability
- Higher isolation prevents more anomalies but reduces concurrency
- An index speeds reads on the indexed columns but slows writes and uses space
---
## Transactions and ACID

| Property | Meaning | Example |
| --- | --- | --- |
| Atomicity | all or nothing | money leaves A only if it reaches B |
| Consistency | rules hold before and after | balances never negative |
| Isolation | concurrent transactions do not interfere | two transfers do not mix |
| Durability | committed data survives crashes | written to the log |

```sql
START TRANSACTION;
UPDATE accounts SET balance = balance - 500 WHERE id = 1;
UPDATE accounts SET balance = balance + 500 WHERE id = 2;
COMMIT;   -- or ROLLBACK if anything failed
```

## Concurrency anomalies and isolation levels

| Anomaly | What happens |
| --- | --- |
| Dirty read | reading uncommitted data that may be rolled back |
| Non-repeatable read | the same row gives different values in one transaction |
| Phantom read | a repeated query returns new rows |
| Lost update | two writes, one overwrites the other |

| Isolation level | Dirty | Non-repeatable | Phantom |
| --- | --- | --- | --- |
| Read uncommitted | possible | possible | possible |
| Read committed | prevented | possible | possible |
| Repeatable read | prevented | prevented | possible |
| Serializable | prevented | prevented | prevented |

**Locking:** shared (read) locks allow other readers; exclusive (write) locks allow no one else. **Two-phase locking** (grow, then shrink) guarantees serializable schedules.

## Indexing

| Index type | Good for |
| --- | --- |
| B-tree / B+ tree (default) | equality and range queries, sorting |
| Hash | exact equality only |
| Composite | queries filtering on several columns (leftmost columns first) |
| Clustered | table rows stored in index order (one per table) |
| Covering | index holds all columns a query needs |

:::example Composite index order
Index on (dept, salary). Which query can use it fully: WHERE dept = 'IT' AND salary > 50000, or WHERE salary > 50000 alone?

**Solution.** The first. The second skips the leftmost column, so the index cannot be used efficiently.
:::

## Query optimization checklist

- Use `EXPLAIN` to see the query plan (full scan vs index).
- Index columns used in WHERE, JOIN and ORDER BY.
- Select only needed columns, not `SELECT *`.
- Avoid functions on indexed columns in WHERE (`WHERE YEAR(date) = 2026` stops index use; use a date range).
- Avoid N + 1 queries; fetch related rows with one JOIN.
- Paginate large results with LIMIT.

## Practice

**Q1.** Which ACID property guarantees data survives a power cut after COMMIT? **Answer: Durability.**

**Q2.** Lowest isolation level that prevents dirty reads? **Answer: Read committed.**

**Q3.** Which index type cannot help with WHERE price BETWEEN 100 AND 200? **Answer: Hash index.**

:::practice aptitude
Practise database questions in the Aptitude Trainer.
:::
