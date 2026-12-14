---
title: LLM output evaluation, RAG and AI agents
summary: How to judge LLM answers (accuracy, relevance, faithfulness, format), build evaluation sets, how retrieval-augmented generation works step by step, and what AI agents are — tools, planning, memory and guardrails.
agent_category: Technical Aptitude
agent_topic:
- LLM Output Evaluation
- RAG & AI Agents
takeaways:
- Evaluate on a fixed test set with clear criteria, not on a few hand-picked examples
- RAG: chunk documents, embed them, retrieve the most similar chunks, and answer from them
- An agent is an LLM in a loop that chooses tools, observes results and continues until done
---
## Evaluating LLM output

| Criterion | Question |
| --- | --- |
| Correctness | Are the facts right? |
| Relevance | Does it answer the actual question? |
| Faithfulness (groundedness) | Is every claim supported by the given sources? |
| Completeness | Does it cover all parts of the request? |
| Format | Does it follow the required structure (JSON, length)? |
| Safety and tone | Is it appropriate for the audience? |

| Method | Use |
| --- | --- |
| Exact match / tests | code, classification, extraction |
| Human rating with a rubric | open-ended writing |
| LLM-as-judge | scale ratings with a clear rubric (check it against humans) |
| A/B comparison | which prompt or model is better |
| Metrics | accuracy, precision/recall, BLEU/ROUGE (text overlap), latency, cost |

:::tip
Build a **golden set** of 50–200 real inputs with expected answers, including edge cases. Re-run it after every prompt or model change to catch regressions.
:::

## Retrieval-augmented generation (RAG)

1. **Chunk** documents into passages (e.g. 300–800 tokens, with some overlap).
2. **Embed** each chunk into a vector that captures its meaning.
3. **Store** vectors in a vector database (FAISS, pgvector, Pinecone).
4. **Retrieve**: embed the question and fetch the top-k most similar chunks (cosine similarity), often with keyword search too (hybrid) and re-ranking.
5. **Generate**: give the chunks and the question to the LLM; tell it to answer only from them and cite them.

| RAG problem | Fix |
| --- | --- |
| Wrong chunks retrieved | better chunking, hybrid search, re-ranker |
| Answer ignores sources | instruct "answer only from the context; else say not found" |
| Outdated facts | re-index documents regularly |
| Slow or costly | smaller k, caching, smaller models for retrieval steps |

## AI agents

An **agent** = an LLM + **tools** + a **loop**: think → act (call a tool) → observe → repeat until the goal is done.

| Part | Example |
| --- | --- |
| Tools | web search, database query, calculator, code runner, email API |
| Planning | break the goal into steps (ReAct: reason + act) |
| Memory | short-term (conversation) and long-term (stored notes, vector DB) |
| Guardrails | allowed actions, budgets, human approval for risky steps |
| Multi-agent | specialised agents (researcher, writer, reviewer) coordinated by an orchestrator |

:::example RAG or agent?
**Q.** A bot answers questions from the HR policy PDF. **Answer: RAG.**
**Q.** A bot books a meeting room, checks calendars and emails attendees. **Answer: an agent with tools.**
:::

## Practice

**Q1.** An answer sounds right but cites a policy that is not in the documents. Which criterion fails? **Answer: Faithfulness (groundedness).**

**Q2.** Which RAG step turns text into vectors? **Answer: Embedding.**

**Q3.** What loop do agents follow? **Answer: Reason → act with a tool → observe → repeat.**

:::practice aptitude
Practise technical questions in the Aptitude Trainer.
:::
