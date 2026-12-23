---
title: Distributed systems, performance and scalability
agent_category: Computer Fundamentals
agent_topic:
- Distributed Systems
- Performance & Scalability
summary: Why systems are distributed, the CAP theorem, replication and sharding, consistency models, caching, latency versus throughput, and vertical versus horizontal scaling.
takeaways:
- CAP: during a network partition you must choose consistency or availability
- Horizontal scaling adds machines; vertical scaling makes one machine bigger
- Latency is time per request; throughput is requests per second
---
## Why distribute?

- **Scale**: one machine cannot serve millions of users.
- **Reliability**: if one node fails, others continue.
- **Latency**: servers near users respond faster.

Challenges: network failures, clock differences, partial failures, keeping data consistent.

## CAP theorem

| Letter | Meaning |
| --- | --- |
| C — Consistency | every read sees the latest write |
| A — Availability | every request gets a response |
| P — Partition tolerance | the system works despite lost messages between nodes |

Networks do fail, so P is required; during a partition, choose **CP** (refuse some requests, e.g. banking) or **AP** (answer with possibly stale data, e.g. social feeds).

| Consistency model | Meaning |
| --- | --- |
| Strong | reads always return the latest write |
| Eventual | replicas agree after some time |
| Read-your-writes | you always see your own updates |

## Replication and sharding

| Technique | What it does | Benefit |
| --- | --- | --- |
| Replication | copies of the same data on several nodes | availability, read scaling |
| Sharding (partitioning) | different data on different nodes (e.g. by user ID) | write scaling, more storage |
| Leader–follower | writes go to the leader, reads from followers | simple consistency |
| Consensus (Raft, Paxos) | nodes agree on a value despite failures | safe leader election |

## Performance

:::formula
Throughput = requests completed ÷ time
Little's law: requests in the system = arrival rate × average time in system
Availability: 99.9% ≈ 8.8 hours of downtime per year; 99.99% ≈ 53 minutes
:::

:::example Little's law
A service receives 200 requests per second and each takes 0.05 s. How many are in progress on average?

**Solution.** 200 × 0.05 = **10 requests**.
:::

## Scalability

| | Vertical (scale up) | Horizontal (scale out) |
| --- | --- | --- |
| How | bigger CPU, more RAM | more servers behind a load balancer |
| Limit | hardware maximum | nearly unlimited |
| Failure | single point of failure | survives node loss |
| Needs | nothing special | stateless servers, shared storage |

Other tools: **caching** (Redis, CDN), **message queues** (Kafka, RabbitMQ) to absorb spikes, **asynchronous processing**, **database read replicas**, **rate limiting**.

## Practice

**Q1.** A payment system prefers to reject requests rather than show wrong balances during a partition. CP or AP? **Answer: CP.**

**Q2.** Splitting users across databases by user ID is called? **Answer: Sharding.**

**Q3.** 1,000 requests/s, each takes 0.2 s. Average requests in progress? **Answer: 200.**

:::practice aptitude
Practise system questions in the Aptitude Trainer.
:::
