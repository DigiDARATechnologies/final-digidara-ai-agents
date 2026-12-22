---
title: Network and flow analysis
agent_category: Analytical Reasoning
agent_topic:
- Network & Flow Analysis
summary: Find the maximum flow through a network of pipes, roads or data links, locate the bottleneck, and use flow conservation to fill in unknown flows.
takeaways:
- Flow into a node equals flow out (except at source and sink)
- Maximum flow equals the capacity of the smallest cut that separates source from sink
- The bottleneck is the set of links in that smallest cut
---
## Flow conservation

:::example Missing flow
At junction J, 30 units arrive from A and 20 from B. 35 units leave to C. How much leaves to D?

**Solution.** In = 50, so out = 50. To D = 50 − 35 = **15**.
:::

## Maximum flow

:::example Pipe network
Capacities (litres per minute): S→A 10, S→B 5, A→B 4, A→T 7, B→T 8. Maximum flow from S to T?

**Solution.**
- S→A→T: 7
- S→A→B→T: 3 (A has 3 left from S; A→B allows 4)
- S→B→T: 5 (B→T now carries 3 + 5 = 8, its limit)
- Total = **15**

Check with a cut: everything leaving S is 10 + 5 = 15. No flow can exceed that.
:::

:::formula
Max flow = min cut capacity (the smallest total capacity of links you could cut to separate source and sink)
:::

## Bottlenecks

:::example Upgrade decision
In the pipe network, does upgrading A→T alone raise the maximum flow?

**Solution.** **No.** Two cuts are full at 15: the links out of S (10 + 5) and the links into T (7 + 8). To carry more, you must widen **at least one link in each** full cut — for example S→A and A→T together.
:::

## Where this appears

| Network | Flow |
| --- | --- |
| Roads | cars per hour |
| Data networks | megabits per second |
| Supply chain | units per day |
| Pipelines | litres per minute |

## Practice

**Q1.** A node receives 12 and 18 units and sends 10 to X. How much to Y, its only other exit? **Answer: 20.**

**Q2.** Two parallel roads of 400 and 600 cars/hour lead into a bridge of 800 cars/hour. Maximum through traffic? **Answer: 800 cars/hour** (the bridge is the bottleneck).

:::practice aptitude
Practise network questions in the Aptitude Trainer.
:::
