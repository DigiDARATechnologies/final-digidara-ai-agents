---
title: Memory management and virtual memory
agent_category: Computer Fundamentals
agent_topic:
- Memory Management
- Memory Management & Virtual Memory
summary: How the OS gives memory to programs — contiguous allocation, paging, segmentation, virtual memory, page faults and page replacement algorithms (FIFO, LRU, Optimal).
takeaways:
- Paging splits memory into fixed-size frames and removes external fragmentation
- Virtual memory lets programs use more memory than physical RAM by keeping pages on disk
- LRU replaces the page used longest ago; Optimal replaces the page needed furthest in the future
---
## Allocation and fragmentation

| Method | Idea | Problem |
| --- | --- | --- |
| Contiguous (first fit, best fit, worst fit) | each program gets one block | external fragmentation |
| Paging | fixed-size pages map to frames | internal fragmentation (last page) |
| Segmentation | variable-size logical parts (code, stack) | external fragmentation |

:::formula
Physical address = frame number × page size + offset
Number of pages = logical address space ÷ page size
:::

:::example Pages
A 32-bit logical address space with 4 KB pages. How many pages?

**Solution.** 2³² / 2¹² = **2²⁰ = about 1 million pages**.
:::

## Virtual memory

- Programs see a large **virtual address space**.
- Only the pages in use are in RAM; the rest wait on disk (swap).
- A **page fault** happens when a needed page is not in RAM; the OS loads it.
- The **TLB** (translation lookaside buffer) caches recent page-table lookups.
- **Thrashing**: too many page faults, the system spends its time swapping.

## Page replacement

Reference string: 7, 0, 1, 2, 0, 3, 0, 4 with **3 frames**.

:::example FIFO
Frames fill with 7, 0, 1 (3 faults). 2 replaces 7 (4). 0 hit. 3 replaces 0 (5). 0 replaces 1 (6). 4 replaces 2 (7).

**Total faults = 7.**
:::

:::example LRU
7, 0, 1 (3 faults). 2 replaces 7 (4). 0 hit. 3 replaces 1 — least recently used (5). 0 hit. 4 replaces 2 (6).

**Total faults = 6.**
:::

:::example Optimal
7, 0, 1 (3). 2 replaces 7 (never used again) (4). 0 hit. 3 replaces 1 (not used again) (5). 0 hit. 4 replaces 2 or 3 (6).

**Total faults = 6** — the lowest possible.
:::

:::remember
**Belady's anomaly**: with FIFO, adding frames can sometimes **increase** page faults. LRU and Optimal never show it.
:::

## Practice

**Q1.** Which fragmentation does paging suffer from? **Answer: Internal.**

**Q2.** What is thrashing? **Answer: constant page faults, so the CPU spends most time swapping pages.**

**Q3.** Which page replacement algorithm can show Belady's anomaly? **Answer: FIFO.**

:::practice aptitude
Practise operating system questions in the Aptitude Trainer.
:::
