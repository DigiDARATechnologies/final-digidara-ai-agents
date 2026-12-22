---
title: Processes, threads and CPU scheduling
agent_category: Computer Fundamentals
agent_topic:
- Process Management
- Process vs Thread
- CPU Scheduling Algorithms
summary: Process states, process versus thread, and the CPU scheduling algorithms — FCFS, SJF, SRTF, priority and round robin — with waiting and turnaround time calculations.
takeaways:
- Turnaround time = completion − arrival; waiting time = turnaround − burst
- SJF gives the lowest average waiting time but can starve long jobs
- Round robin is fair for time-sharing; its quantum decides responsiveness
---
## Process and thread

| | Process | Thread |
| --- | --- | --- |
| What | a program in execution | a unit of work inside a process |
| Memory | own address space | shares the process's memory |
| Creation cost | high | low |
| Communication | needs IPC (pipes, sockets) | through shared variables |
| Crash effect | does not affect other processes | can bring down the whole process |

**Process states:** New → Ready → Running → (Waiting) → Ready … → Terminated. A **context switch** saves one process's state (in its PCB, the Process Control Block) and loads another's.

## Scheduling formulas

:::formula
Turnaround time (TAT) = Completion time − Arrival time
Waiting time (WT) = TAT − Burst time
Response time = first time on CPU − Arrival time
:::

## Worked example

| Process | Arrival | Burst |
| --- | --- | --- |
| P1 | 0 | 5 |
| P2 | 1 | 3 |
| P3 | 2 | 1 |

:::example FCFS (first come, first served)
Order P1 (0–5), P2 (5–8), P3 (8–9).

- WT: P1 0, P2 4, P3 6 → average **3.33**
:::

:::example SJF (non-preemptive)
At 0 only P1 → P1 (0–5). At 5, shortest is P3 (5–6), then P2 (6–9).

- WT: P1 0, P3 3, P2 5 → average **2.67**
:::

:::example SRTF (preemptive SJF)
- 0–1 P1 (4 left). At 1, P2 (3) < 4 → P2 runs 1–2 (2 left). At 2, P3 (1) is shortest → 2–3. Then P2 3–5, P1 5–9.
- Completion: P3 3, P2 5, P1 9. WT: P1 9 − 0 − 5 = 4, P2 5 − 1 − 3 = 1, P3 3 − 2 − 1 = 0 → average **1.67**
:::

:::example Round robin (quantum 2)
- 0–2 P1 (3 left), 2–4 P2 (1 left), 4–5 P3 (done), 5–7 P1 (1 left), 7–8 P2 (done), 8–9 P1 (done).
- Completion: P1 9, P2 8, P3 5. WT: P1 4, P2 4, P3 2 → average **3.33**
:::

## Comparing algorithms

| Algorithm | Preemptive? | Note |
| --- | --- | --- |
| FCFS | no | simple; convoy effect behind long jobs |
| SJF | no | lowest average wait; needs burst estimates |
| SRTF | yes | even lower wait; starvation possible |
| Priority | either | starvation fixed by **ageing** |
| Round robin | yes | fair; large quantum → FCFS, tiny quantum → many switches |
| Multilevel queue | yes | separate queues for system, interactive, batch |

## Practice

**Q1.** Which algorithm can suffer from the convoy effect? **Answer: FCFS.**

**Q2.** A process arrives at 2, bursts 4, completes at 10. Waiting time? **Answer: 4** (TAT 8 − 4).

**Q3.** What fixes starvation in priority scheduling? **Answer: Ageing** (raising priority of waiting processes over time).

:::practice aptitude
Practise operating system questions in the Aptitude Trainer.
:::
