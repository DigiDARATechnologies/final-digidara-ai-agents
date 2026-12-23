---
title: Input–output and sequential tracing
agent_category: Logical Reasoning
agent_topic:
- Input-Output Sequential Tracing
- Input-Output
summary: Follow a machine that rearranges words and numbers step by step, find any step or the final output, and trace a chain of operations.
takeaways:
- Compare the input and step 1 to find exactly what moved and why
- Each step usually places one more item in its final position
- Write every step on its own line; never skip steps in your head
---
## How the machine works

You get an **input line** and a few **steps**. Each step applies the same rule. Find the rule, then answer questions about other steps or other inputs.

:::example Words and numbers
Input: egg 31 bat 57 cup 24

- Step 1: bat egg 31 57 cup 24
- Step 2: bat egg 31 cup 24 57
- Step 3: bat cup egg 31 24 57
- Step 4: bat cup egg 24 31 57

**Rule.** Odd steps move the next word in alphabetical order to the left (after words already arranged). Even steps move the largest remaining number to the right end (before numbers already arranged). The final output has the words in alphabetical order and the numbers in increasing order.

**Q.** How many steps does it take? **Answer: 4.**
:::

:::example Apply the rule to a new input
Input: pen 45 ant 12 sun 30. What is step 2?

**Solution.** Step 1: ant pen 45 12 sun 30. Step 2: **ant pen 12 sun 30 45**.
:::

## Sequential tracing

A chain of operations is a machine for one value.

:::example Chain of operations
Input 5 → × 3 → − 4 → square. Output?

**Solution.** 5 × 3 = 15 → 11 → **121**.
:::

:::example Loop
Start with x = 2. Repeat 3 times: x = 2x + 1. Final x?

**Solution.** 2 → 5 → 11 → **23**.
:::

:::tip
Work backwards when you are given the output and asked for the input: undo each step in reverse order (square root, then + 4, then ÷ 3).
:::

## Practice

**Q1.** Using the first machine, what is step 3 for the input "sun 45 pen 12 ant 30"? **Answer: ant pen sun 12 30 45** (step 1: ant sun 45 pen 12 30; step 2: ant sun pen 12 30 45). This is already the final output.

**Q2.** Input x → + 7 → × 2 → − 6 gives 30. Find x. **Answer: 11.**

**Q3.** x = 1; repeat 4 times: x = x × 3. Final x? **Answer: 81.**

:::practice aptitude
Practise input–output questions in the Aptitude Trainer.
:::
