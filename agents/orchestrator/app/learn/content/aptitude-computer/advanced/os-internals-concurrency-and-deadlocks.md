---
title: OS internals, concurrency and deadlocks
agent_category: Computer Fundamentals
agent_topic:
- Operating System Internals
- Concurrency & Deadlocks
summary: Kernel types, system calls, race conditions, critical sections, mutexes and semaphores, classic synchronisation problems, and deadlock conditions, prevention, avoidance (Banker's algorithm) and detection.
takeaways:
- A race condition happens when the result depends on the timing of threads
- Deadlock needs all four: mutual exclusion, hold and wait, no preemption, circular wait
- Banker's algorithm grants a request only if the system stays in a safe state
---
## OS internals

| Kernel type | Idea | Example |
| --- | --- | --- |
| Monolithic | all services in kernel space; fast | Linux |
| Microkernel | minimal kernel; services in user space; robust | QNX, MINIX |
| Hybrid | mix of both | Windows NT, macOS (XNU) |

- **User mode vs kernel mode**: programs run in user mode; privileged work (I/O, memory) needs kernel mode.
- **System call**: the way a program asks the kernel for a service (open, read, fork, exec).
- **Interrupt**: a signal that makes the CPU pause and handle an event (keyboard, timer, disk).

## Concurrency

:::example Race condition
Two threads each run `count = count + 1` once, starting from 0. Possible results?

**Solution.** **1 or 2.** Both may read 0 before either writes back, so one update is lost.
:::

| Tool | Meaning |
| --- | --- |
| Critical section | code that touches shared data; only one thread at a time |
| Mutex (lock) | only the owner can unlock; one thread inside |
| Semaphore | a counter: wait() decrements, signal() increments; counting or binary |
| Monitor | a language-level construct bundling data and locks |

Requirements for a correct critical-section solution: **mutual exclusion, progress, bounded waiting**.

Classic problems: **producer–consumer** (bounded buffer), **readers–writers**, **dining philosophers**.

## Deadlocks

:::remember
Four necessary conditions (Coffman): **mutual exclusion, hold and wait, no preemption, circular wait**. Break any one and deadlock cannot happen.
:::

| Strategy | How |
| --- | --- |
| Prevention | break a condition, e.g. request all resources at once, or order resources |
| Avoidance | Banker's algorithm: only grant safe requests |
| Detection and recovery | find cycles in the wait-for graph, then kill or roll back a process |
| Ignore | "ostrich algorithm" (most desktop OSs) |

:::example Banker's algorithm
Available = 3. Processes need (max − allocated): P1 needs 2, P2 needs 4, P3 needs 1. Allocated: P1 2, P2 1, P3 3. Is the state safe?

**Solution.** P3 (needs 1 ≤ 3) runs, releases 3 → available 6. P1 (2 ≤ 6) runs, releases 2 → 8. P2 (4 ≤ 8) runs. Safe sequence **P3, P1, P2**.
:::

## Practice

**Q1.** Which condition is broken by numbering resources and always requesting in order? **Answer: Circular wait.**

**Q2.** A semaphore starts at 3. Five threads call wait(). How many block? **Answer: 2.**

**Q3.** Name the mode a program must switch to for disk I/O. **Answer: Kernel mode** (through a system call).

:::practice aptitude
Practise operating system questions in the Aptitude Trainer.
:::
