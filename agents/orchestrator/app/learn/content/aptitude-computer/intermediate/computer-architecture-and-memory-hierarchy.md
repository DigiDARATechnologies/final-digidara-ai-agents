---
title: Computer architecture, organization and memory hierarchy
agent_category: Computer Fundamentals
agent_topic:
- Computer Architecture
- Memory Architecture (Cache/Registers/RAM/ROM)
- Data Representation
summary: Von Neumann and Harvard designs, the instruction cycle, buses, RISC versus CISC, pipelining, the memory hierarchy (registers, cache, RAM, ROM, disk), cache performance and how data is represented.
takeaways:
- Memory hierarchy: registers → cache (L1, L2, L3) → RAM → SSD/HDD; faster means smaller and costlier
- Average access time = hit time + miss rate × miss penalty
- Architecture is what the programmer sees (instruction set); organization is how hardware implements it
---
## Architecture vs organization

| Architecture | Organization |
| --- | --- |
| instruction set, data types, addressing modes | control signals, pipelines, cache design |
| "what the CPU does" | "how the CPU does it" |

## Von Neumann and Harvard

| | Von Neumann | Harvard |
| --- | --- | --- |
| Memory | one memory for code and data | separate memories |
| Bottleneck | shared bus (von Neumann bottleneck) | fewer clashes |
| Used in | most PCs | microcontrollers, CPU caches (split L1) |

**Instruction cycle:** Fetch → Decode → Execute → (Store). Registers involved: PC (program counter), IR (instruction register), MAR (memory address register), MDR (memory data register), accumulator.

**Buses:** data bus (carries data), address bus (carries addresses; n lines address 2ⁿ locations), control bus (read/write signals).

## RISC vs CISC

| RISC | CISC |
| --- | --- |
| few, simple instructions | many, complex instructions |
| one instruction per cycle (ideally) | instructions take many cycles |
| easy to pipeline | harder to pipeline |
| ARM, RISC-V | Intel x86 |

:::formula
Pipeline with k stages and n instructions: time = (k + n − 1) cycles (ideal)
Speed-up over no pipeline = n k / (k + n − 1)
:::

:::example Pipeline
5 stages, 100 instructions. **Solution.** Pipelined: 104 cycles. Unpipelined: 500 cycles. Speed-up ≈ **4.8**.
:::

## Memory hierarchy

| Level | Typical size | Typical speed | Volatile? |
| --- | --- | --- | --- |
| Registers | bytes | < 1 ns | yes |
| L1 / L2 / L3 cache | KB to tens of MB | 1–20 ns | yes |
| RAM | GB | ~100 ns | yes |
| ROM / flash | MB–GB | slower | no |
| SSD / HDD | TB | µs to ms | no |

:::formula
Average memory access time = hit time + miss rate × miss penalty
:::

:::example Cache performance
Hit time 2 ns, miss rate 5%, miss penalty 100 ns. **Solution.** 2 + 0.05 × 100 = **7 ns**.
:::

Caches work because of **locality**: temporal (recently used data is used again) and spatial (nearby data is used soon). Mapping methods: direct-mapped, fully associative, set-associative.

## Data representation

| Data | Stored as |
| --- | --- |
| Integers | binary, negatives in 2's complement |
| Real numbers | IEEE 754 floating point (sign, exponent, mantissa) |
| Text | ASCII (7-bit, 128 characters) or Unicode (UTF-8, 1–4 bytes) |
| Images | pixels, each with RGB values (24 bits per pixel is common) |

:::example Image size
A 1920 × 1080 image at 24 bits per pixel, uncompressed? **Solution.** 1920 × 1080 × 3 bytes ≈ **6.2 MB**.
:::

## Practice

**Q1.** How many locations can a 16-bit address bus reach? **Answer: 65,536 (64 K).**

**Q2.** Hit time 1 ns, miss rate 10%, penalty 50 ns. Average access time? **Answer: 6 ns.**

**Q3.** Which register holds the address of the next instruction? **Answer: Program counter.**

:::practice aptitude
Practise computer architecture in the Aptitude Trainer.
:::
