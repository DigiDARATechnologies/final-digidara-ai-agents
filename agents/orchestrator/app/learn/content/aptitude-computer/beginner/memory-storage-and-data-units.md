---
title: Memory, storage and data units
agent_category: Computer Fundamentals
agent_topic:
- Memory & Storage
- Volatile vs Non-Volatile Storage
- Data Unit Quantification
summary: Primary and secondary memory, volatile versus non-volatile storage, RAM and ROM types, and how to convert between bits, bytes, KB, MB, GB and TB.
takeaways:
- Volatile memory (RAM, cache) loses data when power goes; non-volatile (ROM, SSD, HDD) keeps it
- 1 byte = 8 bits; each step up (KB, MB, GB, TB) is × 1024 in binary units
- Faster memory is smaller and costlier per byte
---
## Primary and secondary memory

| Primary | Secondary |
| --- | --- |
| RAM, ROM, cache, registers | HDD, SSD, pen drive, DVD, magnetic tape |
| directly used by the CPU | used through input/output |
| fast, small, costly | slower, large, cheap |

## Volatile vs non-volatile

| Volatile (needs power) | Non-volatile (keeps data) |
| --- | --- |
| RAM (DRAM, SRAM) | ROM (PROM, EPROM, EEPROM) |
| cache | flash memory, SSD |
| registers | hard disk, optical disc |

| RAM type | Used for | Note |
| --- | --- | --- |
| SRAM | cache | faster, costlier, no refresh |
| DRAM | main memory | needs refreshing |

| ROM type | How it is written |
| --- | --- |
| PROM | once, by the user |
| EPROM | erased with UV light |
| EEPROM | erased electrically (flash is a type) |

## Data units

:::formula
1 nibble = 4 bits;  1 byte = 8 bits
1 KB = 1024 bytes;  1 MB = 1024 KB;  1 GB = 1024 MB;  1 TB = 1024 GB;  1 PB = 1024 TB
Storage makers often use 1 KB = 1000 bytes (decimal); KiB, MiB, GiB mean the 1024-based units
:::

:::example Conversions
How many bits in 2 KB? **Solution.** 2 × 1024 × 8 = **16,384 bits**.
:::

:::example Download time
A 500 MB file downloads at 50 Mbps (megabits per second). Time?

**Solution.** 500 MB = 4,000 megabits. 4,000 / 50 = **80 seconds**.
:::

:::warning
"Mb" (megabits) and "MB" (megabytes) differ by 8. Internet speeds are in bits; file sizes are in bytes.
:::

## Practice

**Q1.** Which is volatile: ROM, SSD or RAM? **Answer: RAM.**

**Q2.** How many MB in 3 GB (binary units)? **Answer: 3,072.**

**Q3.** Which memory is used as CPU cache? **Answer: SRAM.**

:::practice aptitude
Practise computer fundamentals in the Aptitude Trainer.
:::
