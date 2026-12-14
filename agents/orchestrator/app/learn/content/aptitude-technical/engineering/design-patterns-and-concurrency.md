---
title: Design patterns and concurrency
summary: The most asked design patterns (Singleton, Factory, Builder, Adapter, Decorator, Observer, Strategy) and practical concurrency — threads, processes, async, locks, race conditions and the Python GIL.
agent_category: Technical Aptitude
agent_topic:
- Design Patterns
- Concurrency
takeaways:
- Creational patterns make objects, structural patterns compose them, behavioural patterns organise communication
- Use threads or async for waiting on I/O; use processes for CPU-heavy work in Python
- Protect shared data with locks, or avoid sharing with queues and immutable data
---
## Design patterns

| Group | Pattern | Use when |
| --- | --- | --- |
| Creational | Singleton | exactly one instance (config, logger) |
| | Factory | create objects without naming the exact class |
| | Builder | build complex objects step by step |
| Structural | Adapter | make an incompatible interface fit |
| | Decorator | add behaviour without changing the class |
| | Facade | a simple interface over a complex system |
| Behavioural | Observer | notify many listeners of changes (events) |
| | Strategy | swap algorithms at run time |
| | Command | wrap an action as an object (undo, queues) |

```python
# Strategy: choose a discount rule at run time
class NoDiscount:
    def apply(self, amount): return amount

class Festive:
    def apply(self, amount): return amount * 0.8

def checkout(amount, rule):
    return rule.apply(amount)

print(checkout(1000, Festive()))   # 800.0
```

## Concurrency

| Model | Best for | Python tool |
| --- | --- | --- |
| Threads | waiting on I/O (network, disk) | threading, ThreadPoolExecutor |
| Processes | CPU-heavy work | multiprocessing, ProcessPoolExecutor |
| Async | thousands of I/O tasks | asyncio (async / await) |

:::remember
Python's **GIL** lets only one thread run Python bytecode at a time, so threads do not speed up CPU-bound Python code. Processes do.
:::

```python
import threading

count = 0
lock = threading.Lock()

def work():
    global count
    for _ in range(100_000):
        with lock:            # without the lock, updates can be lost
            count += 1

threads = [threading.Thread(target=work) for _ in range(4)]
for t in threads: t.start()
for t in threads: t.join()
print(count)                  # 400000
```

| Problem | Meaning | Fix |
| --- | --- | --- |
| Race condition | result depends on timing | locks, atomic operations |
| Deadlock | threads wait for each other forever | lock ordering, timeouts |
| Starvation | a thread never gets the resource | fair locks, priorities |
| Concurrency vs parallelism | dealing with many tasks vs running them at the same instant | — |

## Practice

**Q1.** Which pattern lets a weather app notify many screens when data changes? **Answer: Observer.**

**Q2.** Which Python tool speeds up a CPU-heavy image filter on 8 cores? **Answer: multiprocessing (processes).**

**Q3.** What can happen to `count` without the lock? **Answer: it can end below 400000 (lost updates).**

:::practice mock-interview
Practise design questions with the Mock Interview agent.
:::
