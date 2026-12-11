---
title: Infosys SP and DSE interview questions
summary: The deeper technical questions reported for Specialist Programmer and Digital Specialist Engineer interviews: your test code, DSA, complexity, design basics and live problem solving.
kind: qa
takeaways:
- SP/DSE interviews often start with the code you wrote in the test
- Be ready to explain time and space complexity and to improve a solution
- Expect live coding: think aloud, start simple, then optimise
---
SP and DSE interviews go beyond the Systems Engineer round. These questions are reported by candidates; the answers are written by SkillDARA.

### Q [Medium] Explain the approach you used for a problem in your coding test.
Describe the problem in one line, the idea you used (for example "a hash map to count values"), why it is correct, and its time and space complexity. If you did not fully solve it, say what you would change. Interviewers value honest analysis.

### Q [Easy] What is time complexity? Why does it matter?
It describes how the running time grows with input size, written in Big-O (O(n), O(n log n), O(n²)). It matters because an O(n²) solution may be fine for 1,000 items but far too slow for 10⁵ items, which is why hidden test cases fail.

### Q [Medium] How would you find duplicates in an array in O(n)?
Use a hash set: for each element, if it is already in the set it is a duplicate; otherwise add it. O(n) time and O(n) space. If values are in the range 1..n, you can mark visited positions inside the array to use O(1) extra space.

### Q [Medium] Which sorting algorithm would you use and why?
For general use, the language's built-in sort (Timsort in Python and for objects in Java; introsort in C++) is O(n log n) and well-tested. **Merge sort** is stable and always O(n log n); **quick sort** is fast in practice and sorts in place; **counting sort** is O(n + k) for small integer ranges.

### Q [Medium] What is the difference between an array and a hash map for lookups?
An array gives O(1) access by **index**; searching for a value takes O(n) unless it is sorted (then binary search, O(log n)). A hash map gives O(1) average access by **key**, at the cost of extra memory and no ordering.

### Q [Medium] Explain recursion. What are its risks?
A function that calls itself on a smaller input until a base case. It makes tree, graph and divide-and-conquer code clear. Risks: deep recursion can overflow the call stack, and repeated sub-problems can be slow unless you memoise them.

### Q [Medium] What is memoisation, and how is it different from tabulation?
Both are dynamic programming. **Memoisation** is top-down: recursive calls store results in a cache. **Tabulation** is bottom-up: fill a table from the smallest sub-problems. Tabulation avoids recursion depth limits and is often faster.

### Q [Medium] When would you use BFS instead of DFS?
Use **BFS** for the shortest path in an unweighted graph or grid, or level-by-level processing. Use **DFS** for exploring all paths, detecting cycles, topological order and connected components; it also uses less memory on wide graphs.

### Q [Hard] How does Dijkstra's algorithm work? When does it fail?
It keeps the shortest known distance to each node and repeatedly takes the closest unfinished node from a min-heap, updating its neighbours. O((V + E) log V). It fails with **negative edge weights**; then you use Bellman-Ford.

### Q [Medium] What is a heap? Where is it used?
A complete binary tree where each parent is smaller (min-heap) or larger (max-heap) than its children. Insert and remove-top take O(log n). Used for priority queues, Dijkstra, finding the k largest items and scheduling.

### Q [Medium] What is a trie?
A tree for storing strings where each edge is a character, so words with a common prefix share a path. Used for autocomplete and prefix search, with lookups in O(length of the word).

### Q [Medium] How do you find the middle of a linked list in one pass?
Use two pointers: slow moves one step and fast moves two. When fast reaches the end, slow is at the middle. The same idea detects cycles.

### Q [Hard] Design a URL shortener at a high level.
Generate a short unique code for each long URL (for example base-62 of an auto-increment ID), store code → URL in a database, and redirect on lookup. Add a cache (such as Redis) for popular links, validate input, and consider expiry and analytics. Keep the answer simple and explain trade-offs.

### Q [Medium] What is the difference between REST and GraphQL?
**REST** exposes fixed endpoints per resource (`/users/5`), and the server decides the response shape. **GraphQL** exposes one endpoint where the client asks for exactly the fields it needs, which avoids over-fetching but adds complexity on the server.

### Q [Medium] What is caching? What problems can it cause?
Storing frequently used data in fast memory so repeated requests are quicker. Problems: **stale data** if the source changes, extra memory use, and choosing an eviction policy such as LRU (least recently used).

### Q [Medium] What is the difference between horizontal and vertical scaling?
**Vertical scaling** adds more power (CPU, RAM) to one machine; simple but limited. **Horizontal scaling** adds more machines behind a load balancer; it can grow much further but needs stateless services and shared data stores.

### Q [Medium] What is version control? Explain a Git branch workflow.
Version control tracks code changes and lets a team work in parallel. A common workflow: create a feature branch from main, commit changes, push, open a pull request for review, and merge after tests pass.

### Q [Medium] How do you test your own code?
Start with the sample cases, then edge cases: empty input, one element, duplicates, negative numbers, very large values. Write unit tests for functions, and think about the worst case for performance.

### Q [Medium] Write code to check whether two strings are anagrams. Can you do it in O(n)?
Sorting both strings and comparing is O(n log n). For O(n), count characters with a dictionary or a 26-length array for the first string, subtract for the second, and check every count is zero.

### Q [Medium] What new technology are you learning, and how would Infosys use it?
Pick one you have actually used: AI/ML, cloud, data engineering or cybersecurity. Say what you built, what you learned, and one way a client could benefit. Mention that Infosys offers platforms in these areas, such as Infosys Topaz for AI and Infosys Cobalt for cloud.

:::tip
In live coding, never sit silently. Say your brute-force idea first, state its complexity, then improve it step by step. A clear path to an optimal solution often scores as well as an instant answer.
:::

:::practice mock-interview
Practise an SP/DSE-level technical interview in the Mock Interview Agent.
:::

:::practice leetcode focus=advanced
Practise data structure problems in Coding Practice.
:::
