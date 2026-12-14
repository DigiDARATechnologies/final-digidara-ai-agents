---
title: Searching and sorting algorithms
summary: Linear and binary search, the main sorting algorithms with their complexities and stability, and advanced topics — binary search on answers, quickselect, counting and radix sort, and lower bounds.
agent_category: Technical Aptitude
agent_topic:
- Searching Algorithms
- Sorting Algorithms
- Searching & Sorting Algorithms
- Advanced Searching & Sorting Algorithms
takeaways:
- Binary search needs sorted data and runs in O(log n)
- Merge sort is stable and always O(n log n); quicksort is fastest on average but O(n²) worst case
- Comparison sorting cannot beat O(n log n); counting and radix sort can, for small integer keys
---
## Searching

```python
def binary_search(a, target):
    lo, hi = 0, len(a) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if a[mid] == target:
            return mid
        if a[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1
```

:::example Comparisons
Maximum comparisons for binary search in 1,000 sorted items? **Solution.** ⌈log₂ 1001⌉ = **10**.
:::

## Sorting summary

| Algorithm | Best | Average | Worst | Space | Stable |
| --- | --- | --- | --- | --- | --- |
| Bubble | O(n) | O(n²) | O(n²) | O(1) | yes |
| Selection | O(n²) | O(n²) | O(n²) | O(1) | no |
| Insertion | O(n) | O(n²) | O(n²) | O(1) | yes |
| Merge | O(n log n) | O(n log n) | O(n log n) | O(n) | yes |
| Quick | O(n log n) | O(n log n) | O(n²) | O(log n) | no |
| Heap | O(n log n) | O(n log n) | O(n log n) | O(1) | no |
| Counting | O(n + k) | O(n + k) | O(n + k) | O(k) | yes |

:::example Bubble sort passes
Array [5, 1, 4, 2] after the first pass of bubble sort?

**Solution.** (5,1) swap → [1,5,4,2]; (5,4) swap → [1,4,5,2]; (5,2) swap → **[1, 4, 2, 5]**.
:::

:::remember
**Stable** means equal keys keep their original order — important when sorting by a second key.
Insertion sort is best for nearly sorted data. Python's built-in sort (Timsort) is stable, O(n log n).
:::

## Advanced searching and sorting

| Technique | Idea | Complexity |
| --- | --- | --- |
| Binary search on the answer | search the smallest value that satisfies a condition (e.g. minimum capacity) | O(n log range) |
| Lower/upper bound | first position ≥ x or > x (bisect in Python) | O(log n) |
| Quickselect | k-th smallest without full sorting | O(n) average |
| Radix sort | sort digit by digit | O(d (n + b)) |
| External sort | merge sorted chunks that do not fit in memory | O(n log n) I/O-aware |
| Search in rotated sorted array | modified binary search | O(log n) |

## Practice

**Q1.** Which sort is stable and guaranteed O(n log n)? **Answer: Merge sort.**

**Q2.** Worst case of quicksort and when? **Answer: O(n²), e.g. already sorted input with the first element as pivot.**

**Q3.** Insertion sort on an already sorted array? **Answer: O(n).**

:::practice leetcode
Practise searching and sorting problems with the coding agent.
:::
