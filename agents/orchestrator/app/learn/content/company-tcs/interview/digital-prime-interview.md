---
title: TCS Digital and Prime interview questions
summary: The deeper questions Digital and Prime candidates report: data structures and algorithms, puzzles, how the web works, databases at scale, and new technologies.
kind: qa
takeaways:
- Digital and Prime interviews go deeper into DSA and problem solving than Ninja
- For puzzles, think out loud: the method matters more than the speed
- Know one new technology (cloud, AI, data) well enough to talk about it for two minutes
---
Digital and Prime interviews usually include everything in the Ninja technical round, plus the topics below. These are reported by 2026 candidates; the answers are written by SkillDARA.

### Q [Easy] What is the difference between a stack and a queue?
A **stack** is Last In, First Out (LIFO): the last item added is removed first, like a pile of plates. Used for undo, function calls and bracket matching. A **queue** is First In, First Out (FIFO), like a ticket line. Used for scheduling and breadth-first search.

### Q [Medium] Compare the time complexity of common sorting algorithms.
**Bubble, selection and insertion sort** take O(n²) on average. **Merge sort** takes O(n log n) in every case but needs extra memory. **Quick sort** takes O(n log n) on average and O(n²) in the worst case, and sorts in place. Insertion sort is fast for nearly-sorted data.

### Q [Easy] How does binary search work, and what does it need?
It needs a **sorted** array. Compare the target with the middle element: if equal, done; if smaller, search the left half; if larger, the right half. Each step halves the range, so it takes O(log n).

### Q [Medium] What is hashing? What is a collision?
Hashing turns a key into an index with a **hash function**, so data can be found in O(1) on average. A **collision** is when two keys get the same index. It is handled by **chaining** (a list in each slot) or **open addressing** (finding another free slot).

### Q [Medium] What is the difference between BFS and DFS?
**BFS** (breadth-first) explores level by level using a queue; it finds the shortest path in an unweighted graph. **DFS** (depth-first) goes as deep as possible first using a stack or recursion; it is used for cycle detection, topological sort and exploring all paths.

### Q [Medium] Explain the tree traversals.
**Inorder** (left, root, right) gives sorted order in a binary search tree. **Preorder** (root, left, right) is used to copy a tree. **Postorder** (left, right, root) is used to delete a tree. **Level order** visits level by level with a queue.

### Q [Medium] What is a binary search tree?
A binary tree where every node's left subtree has smaller values and its right subtree has larger values. Search, insert and delete take O(log n) when the tree is balanced, but O(n) if it becomes a chain.

### Q [Medium] How do you reverse a linked list?
Walk the list with three pointers: `prev` (starts as null), `current` and `next`. For each node, save `next`, point `current.next` to `prev`, then move `prev` and `current` one step forward. At the end, `prev` is the new head. O(n) time, O(1) space.

### Q [Hard] How do you detect a cycle in a linked list?
Use **Floyd's method**: a slow pointer moves one step and a fast pointer moves two steps. If there is a cycle, they will meet; if the fast pointer reaches null, there is no cycle. O(n) time, O(1) space.

### Q [Medium] What is dynamic programming?
Solving a problem by breaking it into overlapping sub-problems and **storing** their answers so each is solved once. Examples are Fibonacci with memoisation, minimum coins and longest common subsequence. Use it when a problem has optimal substructure and repeated sub-problems.

### Q [Medium] Puzzle: You have a 3-litre jug and a 5-litre jug. How do you measure exactly 4 litres?
Fill the 5 L jug and pour it into the 3 L jug: 2 L left in the 5 L jug. Empty the 3 L jug and pour the 2 L into it. Fill the 5 L jug again and top up the 3 L jug (needs 1 L). Exactly **4 L** remains in the 5 L jug.

### Q [Medium] Puzzle: 8 identical-looking balls, one is heavier. Find it with a balance in two weighings.
Weigh 3 against 3. If they balance, the heavy ball is in the remaining 2: weigh them against each other. If one side is heavier, take its 3 balls and weigh 1 against 1: if they balance, it is the third ball; otherwise it is the heavier one.

### Q [Medium] Puzzle: Two ropes each burn in exactly one hour, but unevenly. How do you measure 45 minutes?
Light rope A at **both ends** and rope B at **one end** at the same time. Rope A burns out in 30 minutes. At that moment light the other end of rope B; its remaining half-hour now burns in 15 minutes. Total: 30 + 15 = **45 minutes**.

### Q [Hard] Puzzle: 25 horses, 5 tracks, no timer. What is the minimum number of races to find the fastest 3?
**7 races.** Race 5 groups of 5 (5 races). Race the 5 winners (race 6): the winner is the fastest overall. Only 5 horses can still be 2nd or 3rd: the 2nd and 3rd of race 6, the 2nd and 3rd from the overall winner's group, and the 2nd from the race-6 runner-up's group. Race them (race 7); the top two are 2nd and 3rd overall.

### Q [Medium] What happens when you type a URL in the browser and press Enter?
The browser finds the server's IP address through **DNS**, opens a **TCP** connection (and a **TLS** handshake for HTTPS), and sends an **HTTP request**. The server processes it and returns an HTTP response with HTML. The browser then loads CSS, JavaScript and images and renders the page.

### Q [Medium] What is a REST API?
A way for programs to talk over HTTP using resources identified by URLs. Clients use methods such as **GET** (read), **POST** (create), **PUT/PATCH** (update) and **DELETE**, and data usually travels as JSON. REST APIs are stateless: each request carries everything the server needs.

### Q [Medium] What is the difference between SQL and NoSQL databases?
**SQL** databases (MySQL, PostgreSQL) store data in tables with a fixed schema and support joins and strong transactions. **NoSQL** databases (MongoDB, Redis, Cassandra) use documents, key-value pairs or other models with flexible schemas, and scale out easily for very large or fast-changing data.

### Q [Medium] What is indexing in a database?
An index is a separate structure (usually a B-tree) that lets the database find rows quickly without scanning the whole table, like an index at the back of a book. It speeds up reads but slows down inserts and updates slightly and uses extra space.

### Q [Medium] What are ACID properties?
**Atomicity:** a transaction happens fully or not at all. **Consistency:** data stays valid according to the rules. **Isolation:** parallel transactions do not disturb each other. **Durability:** once committed, the data survives a crash.

### Q [Easy] What is Git? What is the difference between git merge and git rebase?
Git is a version control system that tracks changes and lets teams work in parallel on branches. **Merge** joins two branches with a merge commit and keeps the full history. **Rebase** moves your commits on top of another branch, giving a straight history.

### Q [Medium] What is machine learning? Give an example.
Machine learning lets a program **learn patterns from data** instead of following hand-written rules. In supervised learning it learns from labelled examples, for example predicting house prices from past sales or classifying emails as spam.

### Q [Medium] What are microservices?
An application built as many small, independent services (orders, payments, users), each with its own code and often its own database, talking through APIs. Each can be deployed and scaled separately, but the system is harder to monitor and debug than one single application.

### Q [Easy] Which new technology are you interested in, and why?
Pick one you have actually worked with: cloud, AI/ML, data analytics or cybersecurity. Explain what it is in two lines, what you built or learned (a project or certification), and how it helps businesses. Digital and Prime interviewers like candidates who keep learning on their own.

:::tip
For puzzles and DSA questions, think out loud. Say your first idea, even if it is slow, then improve it. Interviewers judge how you reason, not only the final answer.
:::

:::practice mock-interview
Practise a Digital or Prime-level technical interview in the Mock Interview Agent.
:::

:::practice leetcode focus=oop
Practise data structure problems in Coding Practice.
:::
