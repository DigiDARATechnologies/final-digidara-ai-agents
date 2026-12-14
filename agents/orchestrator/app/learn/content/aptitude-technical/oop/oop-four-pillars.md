---
title: OOP basics and the four pillars
summary: Classes and objects, then encapsulation, abstraction, inheritance and polymorphism — with overloading versus overriding, abstract classes versus interfaces, and the advanced points interviewers ask about.
agent_category: Technical Aptitude
agent_topic:
- Object-Oriented Basics
- Object-Oriented Programming
- OOP Four Pillars
- Advanced OOP Four Pillars
takeaways:
- A class is a blueprint; an object is an instance of it
- Encapsulation hides data; abstraction hides complexity
- Overloading is compile-time polymorphism; overriding is run-time polymorphism
---
## Classes and objects

```python
class Account:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.__balance = balance      # private by name-mangling

    def deposit(self, amount):
        if amount > 0:
            self.__balance += amount

    def balance(self):
        return self.__balance

acc = Account("Asha", 100)
acc.deposit(50)
print(acc.balance())   # 150
```

## The four pillars

| Pillar | Meaning | Example |
| --- | --- | --- |
| Encapsulation | bundle data with methods; restrict direct access | private balance with deposit() |
| Abstraction | show what an object does, hide how | a Shape with area(), details in subclasses |
| Inheritance | a class reuses another class's members | Car extends Vehicle |
| Polymorphism | one interface, many forms | area() differs for Circle and Square |

```python
class Shape:
    def area(self):
        raise NotImplementedError

class Circle(Shape):
    def __init__(self, r): self.r = r
    def area(self): return 3.14 * self.r ** 2

class Square(Shape):
    def __init__(self, s): self.s = s
    def area(self): return self.s ** 2

for sh in [Circle(1), Square(2)]:
    print(sh.area())     # 3.14 then 4
```

## Overloading vs overriding

| | Overloading | Overriding |
| --- | --- | --- |
| Where | same class | subclass |
| Signature | different parameters | same signature |
| Resolved | compile time (Java, C++) | run time |
| Python | not directly (use default args) | yes |

## Advanced points

| Topic | Key fact |
| --- | --- |
| Types of inheritance | single, multilevel, hierarchical, multiple, hybrid |
| Diamond problem | Java avoids multiple class inheritance (uses interfaces); Python uses MRO (C3 linearisation) |
| Abstract class vs interface | abstract class can hold state and some code; interface defines a contract (Java 8+ allows default methods) |
| Access modifiers (Java) | private < default (package) < protected < public |
| Composition vs inheritance | prefer "has-a" composition when "is-a" is doubtful |
| SOLID | Single responsibility, Open/closed, Liskov substitution, Interface segregation, Dependency inversion |

:::interview
"Explain polymorphism with an example": describe a `Payment` interface with `pay()`, implemented by `CardPayment` and `UpiPayment`; the checkout code calls `pay()` without knowing which one it has.
:::

## Practice

**Q1.** Which pillar is shown by making fields private with getters and setters? **Answer: Encapsulation.**

**Q2.** Java method with the same name but different parameters in one class? **Answer: Overloading.**

**Q3.** Can a Java class extend two classes? **Answer: No; it can implement many interfaces.**

:::practice mock-interview
Practise OOP interview questions with the Mock Interview agent.
:::
