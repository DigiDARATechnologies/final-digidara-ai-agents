---
title: Greedy algorithms and dynamic programming
summary: When a greedy choice works (activity selection, fractional knapsack, Huffman) and when you need dynamic programming — overlapping subproblems, memoisation and tabulation, with climbing stairs, coin change, 0/1 knapsack and LCS.
agent_category: Technical Aptitude
agent_topic:
- Greedy Algorithms
- Dynamic Programming
takeaways:
- Greedy picks the best option now and never looks back; it works only when that is provably optimal
- DP solves each subproblem once and stores the result
- Define the state, the transition, the base case — then fill a table
---
## Greedy algorithms

| Problem | Greedy rule | Optimal? |
| --- | --- | --- |
| Activity selection | pick the activity that ends earliest | yes |
| Fractional knapsack | take items by highest value per kg | yes |
| Huffman coding | merge the two least frequent symbols | yes |
| Coins 1, 2, 5, 10 | take the largest coin that fits | yes for this system |
| Coins 1, 3, 4 for amount 6 | largest first gives 4 + 1 + 1 (3 coins) | **no** — 3 + 3 is 2 coins |

:::example Activity selection
Activities (start, end): (1, 3), (2, 5), (4, 6), (6, 8), (5, 9). Maximum non-overlapping?

**Solution.** Sort by end: take (1, 3), then (4, 6), then (6, 8). **3 activities.**
:::

## Dynamic programming

DP works when a problem has **overlapping subproblems** and **optimal substructure**.

| Style | How |
| --- | --- |
| Memoisation (top-down) | recursion + cache |
| Tabulation (bottom-up) | fill an array from the base case upwards |

:::example Climbing stairs
You climb 1 or 2 steps at a time. Ways to climb 5 steps?

**Solution.** ways(n) = ways(n − 1) + ways(n − 2), ways(1) = 1, ways(2) = 2 → 1, 2, 3, 5, **8**.
:::

```python
def coin_change(coins, amount):
    INF = float("inf")
    dp = [0] + [INF] * amount
    for a in range(1, amount + 1):
        for c in coins:
            if c <= a:
                dp[a] = min(dp[a], dp[a - c] + 1)
    return dp[amount] if dp[amount] != INF else -1

print(coin_change([1, 3, 4], 6))   # 2
```

:::example 0/1 knapsack
Capacity 5. Items (weight, value): (1, 1), (3, 4), (4, 5), (2, 3). Best value?

**Solution.** (3, 4) + (2, 3) = weight 5, value **7**. Other choices: (4, 5) + (1, 1) = 6.
:::

:::example Longest common subsequence
LCS of "ABCBDAB" and "BDCABA"? **Solution.** Length **4** (for example "BCBA").
:::

| Classic DP | State |
| --- | --- |
| Fibonacci, stairs | dp[i] = answer for i |
| Coin change | dp[a] = fewest coins for amount a |
| 0/1 knapsack | dp[i][w] = best value with first i items and capacity w |
| LCS / edit distance | dp[i][j] for prefixes of both strings |
| Longest increasing subsequence | dp[i] = LIS ending at i (O(n log n) with binary search) |

## Practice

**Q1.** Ways to climb 6 steps (1 or 2 at a time)? **Answer: 13.**

**Q2.** Fewest coins for 11 with coins 1, 2, 5? **Answer: 3** (5 + 5 + 1).

**Q3.** Is 0/1 knapsack solved correctly by a greedy value-per-weight rule? **Answer: No — use DP.**

:::practice leetcode
Practise greedy and DP problems with the coding agent.
:::
