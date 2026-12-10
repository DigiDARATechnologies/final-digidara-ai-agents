---
title: Stacks, queues and linked lists
summary: LIFO stacks and FIFO queues with their operations and uses, circular queues, deques and priority queues, and singly, doubly and circular linked lists with classic problems.
agent_category: Technical Aptitude
agent_topic:
- Stacks & Queues
- Linked Lists
- Data Structures
takeaways:
- Stack = last in, first out; queue = first in, first out
- Linked lists insert and delete in O(1) at a known node but need O(n) to find a node
- Floyd's slow and fast pointers detect a cycle in O(n) time and O(1) space
---
## Stacks

| Operation | Time |
| --- | --- |
| push, pop, peek | O(1) |

Uses: function calls, undo, matching brackets, expression evaluation, DFS.

:::example Stack trace
push 1, push 2, pop, push 3, push 4, pop, pop. What remains?

**Solution.** [1, 2] → [1] → [1, 3, 4] → [1, 3] → **[1]**.
:::

:::example Postfix evaluation
Evaluate 2 3 4 * + .

**Solution.** Push 2, 3, 4. "*" → 3 × 4 = 12. "+" → 2 + 12 = **14**.
:::

## Queues

| Type | Idea |
| --- | --- |
| Simple queue | enqueue at rear, dequeue at front |
| Circular queue | rear wraps round to reuse space: next = (i + 1) % size |
| Deque | add or remove at both ends |
| Priority queue | removes the highest-priority item first (usually a heap) |

Uses: scheduling, printers, BFS, message queues.

:::example Two stacks make a queue
Push into stack A; to dequeue, if B is empty move all of A into B, then pop B. Each item moves at most twice, so operations are **O(1) amortised**.
:::

## Linked lists

| | Array | Linked list |
| --- | --- | --- |
| Access i-th | O(1) | O(n) |
| Insert at head | O(n) | O(1) |
| Memory | contiguous | nodes with pointers |

Types: **singly** (next), **doubly** (next and prev), **circular** (last points to first).

```python
def reverse(head):
    prev = None
    while head:
        head.next, prev, head = prev, head, head.next
    return prev

def has_cycle(head):
    slow = fast = head
    while fast and fast.next:
        slow, fast = slow.next, fast.next.next
        if slow is fast:
            return True
    return False
```

## Practice

**Q1.** Which structure checks balanced brackets? **Answer: Stack.**

**Q2.** Time to find the middle of a linked list with slow and fast pointers? **Answer: O(n), one pass.**

**Q3.** In a circular queue of size 5, rear is at index 4. Next rear index? **Answer: 0.**

:::practice leetcode
Practise stack, queue and list problems with the coding agent.
:::
