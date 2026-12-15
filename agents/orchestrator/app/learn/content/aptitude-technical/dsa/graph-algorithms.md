---
title: Graph algorithms
summary: Graph representations, BFS and DFS, shortest paths (Dijkstra, Bellman–Ford, Floyd–Warshall), minimum spanning trees (Prim, Kruskal), topological sort and cycle detection.
agent_category: Technical Aptitude
agent_topic:
- Graph Algorithms
takeaways:
- BFS finds shortest paths in unweighted graphs; DFS explores deep first and finds cycles and components
- Dijkstra needs non-negative weights; Bellman–Ford handles negative weights
- A tree with V vertices has V − 1 edges; an MST connects all vertices at minimum total weight
---
## Representations

| | Adjacency matrix | Adjacency list |
| --- | --- | --- |
| Space | O(V²) | O(V + E) |
| Check edge u–v | O(1) | O(degree) |
| Best for | dense graphs | sparse graphs (most real ones) |

## BFS and DFS

```python
from collections import deque

def bfs(graph, start):
    seen, order, q = {start}, [], deque([start])
    while q:
        node = q.popleft()
        order.append(node)
        for nxt in graph[node]:
            if nxt not in seen:
                seen.add(nxt)
                q.append(nxt)
    return order

g = {"A": ["B", "C"], "B": ["D"], "C": ["D"], "D": []}
print(bfs(g, "A"))   # ['A', 'B', 'C', 'D']
```

| | BFS | DFS |
| --- | --- | --- |
| Uses | queue | stack or recursion |
| Finds | shortest path (unweighted), levels | cycles, components, topological order |
| Time | O(V + E) | O(V + E) |

## Shortest paths

| Algorithm | Handles | Time |
| --- | --- | --- |
| BFS | unweighted | O(V + E) |
| Dijkstra | non-negative weights | O((V + E) log V) with a heap |
| Bellman–Ford | negative weights; detects negative cycles | O(V E) |
| Floyd–Warshall | all pairs | O(V³) |

:::example Dijkstra
Edges: A–B 4, A–C 1, C–B 2, B–D 1, C–D 5. Shortest A to D?

**Solution.** A→C (1), C→B (3), B→D (**4**). Direct paths A–B–D = 5 and A–C–D = 6 are longer.
:::

## Minimum spanning tree

| Algorithm | Idea |
| --- | --- |
| Kruskal | sort edges by weight; add each edge that does not make a cycle (union–find) |
| Prim | grow from one vertex, always adding the cheapest edge leaving the tree |

:::example Kruskal
Edges: A–B 1, B–C 2, A–C 3, C–D 4, B–D 5. MST weight?

**Solution.** Take A–B (1), B–C (2), skip A–C (cycle), take C–D (4). Total **7**, with 3 edges for 4 vertices.
:::

## Topological sort and cycles

- **Topological sort** orders tasks so each comes after its prerequisites; only for DAGs (directed acyclic graphs). Kahn's algorithm repeatedly removes nodes with in-degree 0.
- **Cycle detection**: in undirected graphs, a visited neighbour that is not the parent; in directed graphs, a node already on the current DFS path.

## Practice

**Q1.** Which algorithm finds the fewest flights between two cities (all flights equal)? **Answer: BFS.**

**Q2.** Can Dijkstra handle negative edge weights? **Answer: No — use Bellman–Ford.**

**Q3.** Edges in an MST of 10 vertices? **Answer: 9.**

:::practice leetcode
Practise graph problems with the coding agent.
:::
