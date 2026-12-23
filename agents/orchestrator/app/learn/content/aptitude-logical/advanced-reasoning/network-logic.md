---
title: Network logic
agent_category: Logical Reasoning
agent_topic:
- Network Logic
summary: Reason about routes and connections — shortest paths, counting paths in a grid, reachability, and which link failure cuts a network.
takeaways:
- Shortest path: check every route, or grow the shortest known distances step by step
- Paths on an m × n grid moving only right and up = C(m + n, m)
- A link whose removal disconnects the network is a single point of failure
---
## Shortest path

:::example Road network
Roads (km): A–B 4, A–C 2, C–B 1, B–D 5, C–D 8. Shortest route from A to D?

**Solution.**
- A–B–D = 9
- A–C–D = 10
- A–C–B–D = 2 + 1 + 5 = **8** ✓
:::

:::tip
Dijkstra's idea in one line: always extend the closest unfinished place first. From A: C (2), then B via C (3), then D via B (8).
:::

## Counting paths

:::formula
Moving only right or up on a grid m steps across and n steps up: number of paths = C(m + n, m)
:::

:::example Grid paths
How many shortest paths go from one corner of a 3 × 2 grid to the opposite corner?

**Solution.** C(5, 2) = **10**.
:::

:::example Through a point
Paths across a 4 × 4 grid that pass through the centre point (2, 2)?

**Solution.** C(4, 2) × C(4, 2) = 6 × 6 = **36**.
:::

## Connections and failures

:::example Single point of failure
Offices: Head office H is linked to branches P and Q. P is linked to R. Q is linked to R. S is linked only to R. Which single link failure cuts some office off?

**Solution.** Every office except S has two routes. Only the **R–S link** disconnects S.
:::

| Network shape | Links for n nodes | Weak point |
| --- | --- | --- |
| Star | n − 1 | the centre |
| Ring | n | breaks if two links fail |
| Full mesh | n(n − 1)/2 | very robust, costly |

## Practice

**Q1.** Links in a full mesh of 6 computers? **Answer: 15.**

**Q2.** Shortest paths across a 2 × 2 grid? **Answer: 6.**

**Q3.** In a star network of 8 computers, which failure stops everything? **Answer: the central hub.**

:::practice aptitude
Practise network questions in the Aptitude Trainer.
:::
