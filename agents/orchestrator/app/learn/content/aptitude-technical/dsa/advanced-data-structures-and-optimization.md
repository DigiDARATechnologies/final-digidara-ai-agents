---
title: Advanced data structures and algorithm optimization
summary: A map of all data structures and when to use each, plus tries, segment and Fenwick trees, union–find and LRU caches, and the techniques that turn slow solutions into fast ones.
agent_category: Technical Aptitude
agent_topic:
- Advanced Data Structures
- Algorithm Optimization
- Advanced Data Structures and Algorithms
takeaways:
- Choose the structure by the operation you need most often
- Common speed-ups: hashing, sorting first, two pointers, sliding window, prefix sums, binary search, memoisation
- Trie for prefixes, union–find for connectivity, segment or Fenwick tree for range queries with updates
---
## Data structures at a glance

| Need | Use | Key operations |
| --- | --- | --- |
| Index access | array / list | O(1) access |
| Fast lookup by key | hash map / set | O(1) average |
| LIFO / FIFO | stack / queue / deque | O(1) |
| Always get min or max | heap (priority queue) | O(log n) push/pop |
| Sorted order with updates | balanced BST / TreeMap | O(log n) |
| Relationships | graph | BFS / DFS O(V + E) |

## Advanced data structures

| Structure | Solves | Time |
| --- | --- | --- |
| Trie | prefix search, autocomplete | O(length of word) |
| Union–find (disjoint set) | are two items connected? merge groups | almost O(1) with path compression and union by rank |
| Segment tree | range sum or min with point updates | O(log n) query and update |
| Fenwick (binary indexed) tree | prefix sums with updates | O(log n) |
| LRU cache | evict the least recently used item | O(1) with hash map + doubly linked list |
| Bloom filter | "definitely not present / maybe present" | O(k), tiny memory |
| Monotonic stack | next greater element | O(n) total |

## Algorithm optimization techniques

| Slow idea | Faster idea | From → to |
| --- | --- | --- |
| Check every pair for a target sum | hash set of seen values | O(n²) → O(n) |
| Recompute every window sum | sliding window | O(n k) → O(n) |
| Sum each range again | prefix sums | O(n) per query → O(1) |
| Linear search in sorted data | binary search | O(n) → O(log n) |
| Recursion with repeats | memoisation / DP | O(2ⁿ) → O(n) or O(n²) |
| Sort to find top k | heap of size k | O(n log n) → O(n log k) |

:::example Two-sum in O(n)
```python
def two_sum(nums, target):
    seen = {}
    for i, x in enumerate(nums):
        if target - x in seen:
            return [seen[target - x], i]
        seen[x] = i

print(two_sum([2, 7, 11, 15], 9))   # [0, 1]
```
:::

:::example Sliding window
Longest substring without repeating characters in "abcabcbb"? **Solution.** Keep a window with no repeats, moving the left edge past duplicates: **3** ("abc").
:::

:::tip
In interviews: state the brute force and its complexity first, then name the bottleneck and the structure that removes it.
:::

## Practice

**Q1.** Best structure for autocomplete? **Answer: Trie.**

**Q2.** Best structure to check whether two computers are in the same network as links are added? **Answer: Union–find.**

**Q3.** Maximum sum of any 3 consecutive items in [2, 1, 5, 1, 3, 2]? **Answer: 9** (5 + 1 + 3).

:::practice leetcode
Practise advanced problems with the coding agent.
:::
