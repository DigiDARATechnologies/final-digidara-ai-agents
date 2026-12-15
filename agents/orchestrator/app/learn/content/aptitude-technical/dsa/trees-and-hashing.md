---
title: Trees and hashing
summary: Binary trees and traversals, binary search trees, balanced trees and heaps, and hash tables — hash functions, collisions, chaining, open addressing and load factor.
agent_category: Technical Aptitude
agent_topic:
- Trees
- Hashing
takeaways:
- Inorder traversal of a BST gives sorted order
- A balanced BST (AVL, red-black) keeps search, insert and delete at O(log n)
- Hash tables give O(1) average lookup; collisions are handled by chaining or probing
---
## Tree terms

| Term | Meaning |
| --- | --- |
| Root, leaf | top node; node with no children |
| Height | edges on the longest root-to-leaf path |
| Binary tree | each node has at most 2 children |
| Full / complete | every node has 0 or 2 children / all levels filled left to right |

:::formula
Maximum nodes in a binary tree of height h = 2^(h+1) − 1
Minimum height for n nodes = ⌊log₂ n⌋
:::

## Traversals

Tree: root 1, left child 2 (children 4 and 5), right child 3.

| Traversal | Order | Result |
| --- | --- | --- |
| Preorder | root, left, right | 1 2 4 5 3 |
| Inorder | left, root, right | 4 2 5 1 3 |
| Postorder | left, right, root | 4 5 2 3 1 |
| Level order | level by level (BFS) | 1 2 3 4 5 |

## Binary search trees and heaps

- **BST rule**: left subtree < node < right subtree. Search is O(h): O(log n) if balanced, O(n) if skewed.
- **AVL** and **red-black** trees rebalance with rotations.
- **Heap**: a complete binary tree where each parent ≤ children (min-heap). Insert and remove-min are O(log n); building a heap is O(n). Stored in an array: children of i are 2i + 1 and 2i + 2.

:::example BST insert
Insert 50, 30, 70, 20, 40 into an empty BST. Inorder traversal?

**Solution.** **20 30 40 50 70** — always sorted.
:::

## Hashing

| Term | Meaning |
| --- | --- |
| Hash function | maps a key to a bucket index, e.g. key mod table size |
| Collision | two keys map to the same bucket |
| Chaining | each bucket holds a list |
| Open addressing | find another empty slot (linear probing, quadratic probing, double hashing) |
| Load factor | items ÷ buckets; resize when it gets high (about 0.75) |

:::example Linear probing
Table size 7, h(k) = k mod 7. Insert 10, 17, 24.

**Solution.** 10 → 3. 17 → 3 (taken) → **4**. 24 → 3, 4 taken → **5**.
:::

Uses: dictionaries and sets, caches, counting frequencies, detecting duplicates.

## Practice

**Q1.** Preorder of the example tree? **Answer: 1 2 4 5 3.**

**Q2.** Worst-case search in an unbalanced BST? **Answer: O(n).**

**Q3.** In an array-based heap, the parent of index 9? **Answer: index 4** ((9 − 1) // 2).

:::practice leetcode
Practise tree and hashing problems with the coding agent.
:::
