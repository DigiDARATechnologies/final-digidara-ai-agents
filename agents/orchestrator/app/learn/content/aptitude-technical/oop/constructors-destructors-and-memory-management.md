---
title: Constructors, destructors, garbage collection and memory management
summary: Constructors and their types, destructors, stack versus heap memory, garbage collection in Java and Python, reference counting, memory leaks and manual memory in C and C++.
agent_category: Technical Aptitude
agent_topic:
- Constructors/Destructors/Garbage Collection
- Memory Management in Programs
takeaways:
- A constructor initialises a new object; a destructor cleans up before it is destroyed
- Local variables live on the stack; objects created at run time live on the heap
- Garbage collection frees unreachable objects; C and C++ need manual free/delete (or smart pointers)
---
## Constructors

| Type | Meaning |
| --- | --- |
| Default | no parameters |
| Parameterised | takes values to initialise fields |
| Copy (C++) | creates an object from another object |
| Constructor chaining | one constructor calls another (`this(...)` in Java, `super().__init__()` in Python) |

```java
class Student {
    String name;
    int age;
    Student() { this("Unknown", 18); }          // default, chains to the next
    Student(String name, int age) {             // parameterised
        this.name = name;
        this.age = age;
    }
}
```

:::remember
A constructor has no return type and the same name as the class (Java, C++). In Python the constructor is `__init__`. If you write no constructor, the compiler supplies a default one.
:::

## Destructors

| Language | Destructor | When it runs |
| --- | --- | --- |
| C++ | `~ClassName()` | when the object goes out of scope or is deleted — predictable |
| Python | `__del__` | when the reference count reaches zero — not guaranteed timing |
| Java | none (finalize is deprecated) | use try-with-resources and `close()` |

## Stack vs heap

| Stack | Heap |
| --- | --- |
| function calls, local variables | objects created at run time (`new`) |
| automatic, LIFO | managed by GC or manually |
| fast, small | larger, slower |
| overflow → StackOverflowError (deep recursion) | exhaustion → OutOfMemoryError |

## Garbage collection

- **Reachability**: an object no reachable reference points to is garbage.
- **Java**: generational GC (young and old generations), mark-and-sweep style collectors (G1, ZGC).
- **Python**: **reference counting** plus a cycle detector for objects referring to each other.

:::example Reference counting
```python
a = [1, 2]     # list has 1 reference
b = a          # 2 references
del a          # 1 reference
b = None       # 0 → list is freed
```
:::

## Memory management in programs

| Problem | Cause | Fix |
| --- | --- | --- |
| Memory leak | memory never freed (C/C++), or references kept forever (Java/Python caches) | free memory, clear references, weak references |
| Dangling pointer | using memory after `free`/`delete` | set pointers to NULL; use smart pointers |
| Double free | freeing twice | clear ownership rules |
| Buffer overflow | writing past an array | bounds checks |

C++ **smart pointers**: `unique_ptr` (one owner), `shared_ptr` (reference counted), `weak_ptr` (non-owning). **RAII**: resources are released in destructors automatically.

## Practice

**Q1.** Where are objects created with `new` stored? **Answer: on the heap.**

**Q2.** What does Python use first to free memory? **Answer: Reference counting.**

**Q3.** Deep recursion without a base case usually causes which error? **Answer: Stack overflow** (RecursionError in Python).

:::practice mock-interview
Practise OOP and memory questions with the Mock Interview agent.
:::
