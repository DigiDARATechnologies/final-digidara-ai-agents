---
title: SDLC and system software architecture
agent_category: Computer Fundamentals
agent_topic:
- Software Development Lifecycle
- System Software Architecture
summary: The phases of the software development lifecycle, models such as Waterfall, Agile, Spiral and V-model, testing levels, and how system software — compilers, interpreters, assemblers, linkers, loaders and the OS — fits together.
takeaways:
- SDLC: requirements → design → implementation → testing → deployment → maintenance
- Waterfall suits fixed requirements; Agile suits changing ones
- A compiler translates the whole program first; an interpreter runs it line by line
---
## SDLC phases

| Phase | Output |
| --- | --- |
| Requirement analysis | SRS (software requirements specification) |
| Design | architecture, database and UI design |
| Implementation | code |
| Testing | bug reports, test results |
| Deployment | the release in production |
| Maintenance | fixes and updates |

## SDLC models

| Model | Idea | Best when |
| --- | --- | --- |
| Waterfall | one phase after another, no going back | requirements are fixed and clear |
| V-model | each phase has a matching test phase | high-safety systems |
| Spiral | repeated cycles with risk analysis | large, risky projects |
| Incremental | build and deliver in parts | early partial delivery needed |
| Agile (Scrum) | short sprints (1–4 weeks), constant feedback | requirements change often |
| DevOps | development and operations together, CI/CD | frequent releases |

:::remember
Scrum roles: **Product Owner** (what to build), **Scrum Master** (removes blockers), **Development team**. Ceremonies: sprint planning, daily stand-up, sprint review, retrospective.
:::

## Testing levels and types

| Level | Tests |
| --- | --- |
| Unit | one function or class |
| Integration | modules working together |
| System | the whole application |
| Acceptance (UAT) | users confirm it meets needs |

| Type | Meaning |
| --- | --- |
| Black-box | tests behaviour without seeing code |
| White-box | tests with knowledge of the code paths |
| Regression | re-tests old features after changes |
| Alpha / Beta | in-house / real users before release |

## System software architecture

Layers from the bottom: **hardware → firmware (BIOS/UEFI) → OS kernel → system libraries and services → applications**.

| Tool | Job |
| --- | --- |
| Assembler | assembly language → machine code |
| Compiler | whole source program → machine code or bytecode (C, C++, Java to bytecode) |
| Interpreter | runs source line by line (Python, JavaScript) |
| Linker | joins compiled object files and libraries into one executable |
| Loader | loads the executable into memory to run |
| Device driver | lets the OS control a hardware device |

:::example Compiler vs interpreter
**Q.** Which reports all syntax errors before running? **Answer.** A compiler. An interpreter stops at the first error it reaches while running.
:::

## Practice

**Q1.** Which SDLC model fits a startup with changing requirements? **Answer: Agile.**

**Q2.** Which testing re-checks old features after a change? **Answer: Regression testing.**

**Q3.** Which tool combines object files into an executable? **Answer: Linker.**

:::practice aptitude
Practise software engineering questions in the Aptitude Trainer.
:::
