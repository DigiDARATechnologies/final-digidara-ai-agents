---
title: Software types, operating systems and file systems
agent_category: Computer Fundamentals
agent_topic:
- Software Types
- Operating Systems
- File Systems
summary: System, application and utility software, what an operating system does, common OS types, and how file systems organise data on disk.
takeaways:
- System software runs the computer; application software does user tasks
- The OS manages processes, memory, files, devices and security
- File systems (NTFS, FAT32, ext4, APFS) decide how files are stored and found
---
## Types of software

| Type | Examples |
| --- | --- |
| System software | operating systems, device drivers, firmware |
| Application software | browsers, MS Word, games, Photoshop |
| Utility software | antivirus, disk cleanup, compression (zip) |
| Programming tools | compilers, interpreters, IDEs |

| Licence | Meaning |
| --- | --- |
| Open source | source code is public (Linux, Firefox) |
| Proprietary | owned and closed (Windows, MS Office) |
| Freeware | free to use, code closed |
| Shareware | free trial, then pay |

## Operating systems

The OS sits between the hardware and applications.

| OS job | Example |
| --- | --- |
| Process management | runs many programs by sharing the CPU |
| Memory management | gives each program its own memory |
| File management | create, read, delete files and folders |
| Device management | drivers for printers, disks, keyboards |
| Security | user accounts, permissions |
| User interface | command line or graphical (GUI) |

| OS type | Example |
| --- | --- |
| Batch | old mainframes: jobs run one after another |
| Time-sharing / multitasking | Windows, Linux, macOS |
| Real-time | air-bag controllers, robotics |
| Distributed | many machines act as one |
| Mobile | Android, iOS |

:::remember
The **kernel** is the core of the OS. It always stays in memory. **Booting** loads the OS from storage into RAM; the first program is the BIOS or UEFI firmware.
:::

## File systems

| File system | Used by | Note |
| --- | --- | --- |
| FAT32 | USB drives | max file size 4 GB |
| exFAT | large USB drives, SD cards | no 4 GB limit |
| NTFS | Windows | permissions, journaling |
| ext4 | Linux | journaling |
| APFS | macOS, iOS | snapshots, encryption |

:::example Why can't I copy a 6 GB file to my pen drive?
**Solution.** The drive is formatted **FAT32**, which cannot hold a single file over 4 GB. Reformat it as exFAT or NTFS.
:::

## Practice

**Q1.** Is a compiler system software, application software or a programming tool? **Answer: programming tool** (often grouped under system software).

**Q2.** Which OS type must respond within a fixed time? **Answer: Real-time OS.**

**Q3.** Name the core part of an OS. **Answer: The kernel.**

:::practice aptitude
Practise computer fundamentals in the Aptitude Trainer.
:::
