---
title: TCS programming language questions (C, Java, Python)
summary: The language questions TCS technical interviewers ask about C, Java and Python, with short, correct answers you can explain.
kind: qa
takeaways:
- Interviewers ask about the language you wrote on your resume, so prepare that one deeply
- Explain each answer with a one-line example
- Know the differences: they are the most common form of question
---
TCS interviewers usually ask "Which language are you comfortable with?" and then go deep into that one. Prepare your main language fully and read the basics of the others. The answers are written by SkillDARA for you to understand and say in your own words.

### Q [Easy] C: What is a pointer?
A pointer is a variable that stores the **memory address** of another variable. `int *p = &x;` makes `p` point to `x`, and `*p` reads or changes the value of `x`. Pointers are used for dynamic memory, arrays and passing variables by reference.

### Q [Easy] C: What is the difference between call by value and call by reference?
In **call by value**, the function gets a copy, so changes inside do not affect the original. In **call by reference** (in C, by passing a pointer), the function works on the original variable, so changes are visible outside. A swap function needs call by reference.

### Q [Medium] C: What is the difference between malloc() and calloc()?
Both allocate memory on the heap at run time. `malloc(size)` allocates one block and leaves it **uninitialised** (garbage values). `calloc(n, size)` allocates n blocks and sets them all to **zero**. Memory from both must be released with `free()`.

### Q [Medium] C: What is the difference between a structure and a union?
In a **structure**, every member has its own memory, so the size is (at least) the sum of the members. In a **union**, all members share the same memory, so the size is that of the largest member, and only one member holds a valid value at a time.

### Q [Medium] C: What does the static keyword do?
A **static local variable** keeps its value between function calls (it is created once). A **static global variable or function** is visible only inside its own file.

### Q [Easy] C: What is the difference between ++i and i++?
`++i` (pre-increment) increases i first and then uses the new value. `i++` (post-increment) uses the current value first and then increases it. If i = 5, `x = i++` gives x = 5, while `x = ++i` gives x = 6.

### Q [Easy] Java: What are JDK, JRE and JVM?
The **JVM** runs Java bytecode and makes Java platform-independent. The **JRE** is the JVM plus the libraries needed to run programs. The **JDK** is the JRE plus development tools such as the compiler `javac`; you need it to write programs.

### Q [Easy] Java: Why is Java platform-independent?
Java code is compiled into **bytecode**, not machine code. Any system with a JVM can run that bytecode: "write once, run anywhere".

### Q [Easy] Java: What is the difference between == and equals()?
`==` compares **references** (are they the same object?) for objects. `equals()` compares **content** (are the values equal?), when the class defines it, as `String` does. Two separate `String` objects with the same text are `equals()` but not `==`.

### Q [Medium] Java: Why are Strings immutable?
Once created, a `String` cannot change; any "change" creates a new object. This makes strings safe to share between threads, allows the string pool to reuse them, and keeps values like file names and URLs secure. Use `StringBuilder` when you need to change text often.

### Q [Medium] Java: What is the difference between an abstract class and an interface?
An **abstract class** can have fields, constructors and both abstract and normal methods; a class can extend only one. An **interface** mostly declares methods a class promises to provide (it may have default and static methods); a class can implement many. Use an interface for a capability ("can fly") and an abstract class for a shared base ("is a vehicle").

### Q [Medium] Java: What is the difference between final, finally and finalize?
`final` is a keyword: a final variable cannot be reassigned, a final method cannot be overridden, a final class cannot be extended. `finally` is a block after try/catch that always runs, used to close resources. `finalize()` was a method called before garbage collection; it is deprecated and should not be used.

### Q [Medium] Java: What are checked and unchecked exceptions?
**Checked** exceptions (such as `IOException`) are checked at compile time; you must catch them or declare them with `throws`. **Unchecked** exceptions (such as `NullPointerException`, `ArrayIndexOutOfBoundsException`) extend `RuntimeException` and usually signal programming mistakes.

### Q [Medium] Java: What is the difference between ArrayList and LinkedList?
**ArrayList** uses a resizable array: fast access by index, slower inserts in the middle. **LinkedList** uses linked nodes: fast inserts and removals once you are at the position, slower access by index. ArrayList is the usual default.

### Q [Hard] Java: How does a HashMap work?
It stores key-value pairs in an array of **buckets**. The key's `hashCode()` decides the bucket; if several keys land in the same bucket, they are stored together and compared with `equals()`. Average get and put are O(1). That is why a class used as a key must override both `hashCode()` and `equals()`.

### Q [Medium] Java: What is multithreading?
Running several threads inside one program at the same time, for example downloading a file while keeping the screen responsive. In Java you create a thread by extending `Thread` or implementing `Runnable`. Shared data needs `synchronized` or other locks to avoid conflicts.

### Q [Easy] Python: What is the difference between a list and a tuple?
A **list** is mutable (you can add, remove or change items) and written with `[]`. A **tuple** is immutable and written with `()`. Tuples are slightly faster and can be dictionary keys; lists cannot.

### Q [Easy] Python: What is a dictionary?
A collection of **key-value pairs**, like `{"name": "Asha", "age": 21}`. Lookup by key is very fast (average O(1)). Keys must be immutable, such as strings, numbers or tuples.

### Q [Medium] Python: What are *args and **kwargs?
`*args` collects extra **positional** arguments into a tuple; `**kwargs` collects extra **keyword** arguments into a dictionary. They let a function accept any number of arguments: `def log(*args, **kwargs)`.

### Q [Medium] Python: What is the difference between a shallow copy and a deep copy?
A **shallow copy** creates a new outer object but shares the inner objects, so changing a nested list affects both. A **deep copy** (`copy.deepcopy`) copies everything, so the two are fully independent.

### Q [Medium] Python: What is a decorator?
A function that takes another function and returns a new one that adds behaviour, written with `@name` above a function. Common uses are logging, timing and checking permissions without changing the original function's code.

### Q [Medium] Python: What is a generator?
A function that uses `yield` to produce values one at a time instead of building a whole list. It saves memory for large data: `(x * x for x in range(10**6))` creates squares only when asked.

### Q [Easy] Python: What is a lambda function?
A small anonymous function written in one line: `square = lambda x: x * x`. It is often used with `sorted`, `map` and `filter`, for example `sorted(students, key=lambda s: s["marks"])`.

### Q [Hard] Python: Why is a mutable default argument a problem?
Default values are created **once**, when the function is defined. With `def add(item, items=[])`, every call without `items` shares the same list, so values pile up between calls. Use `items=None` and create a new list inside the function.

### Q [Medium] Python: What is the GIL?
The Global Interpreter Lock in standard Python (CPython) lets only one thread run Python bytecode at a time. Threads still help for waiting tasks like network calls, but for heavy CPU work you use `multiprocessing` instead.

:::tip
If the interviewer asks you to write code on paper, write clean code with good variable names, say your logic out loud, and test it with a small example at the end.
:::

:::practice mock-interview
Practise language questions in the Mock Interview Agent.
:::
