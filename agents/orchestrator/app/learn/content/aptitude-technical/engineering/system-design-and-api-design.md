---
title: System design and API design fundamentals
summary: How to approach a system design question — requirements, estimates, components, data model, scaling — with a URL shortener example, and REST API design: resources, methods, status codes, versioning, pagination and security.
agent_category: Technical Aptitude
agent_topic:
- System Design Fundamentals
- API Design
takeaways:
- Start with requirements and rough numbers before drawing boxes
- Typical building blocks: load balancer, app servers, cache, database, queue, CDN
- Good APIs use nouns for resources, HTTP methods for actions and clear status codes
---
## A system design method

1. **Requirements**: functional (what it does) and non-functional (scale, latency, availability).
2. **Estimates**: users, requests per second, storage.
3. **High-level design**: clients → load balancer → app servers → cache → database.
4. **Data model**: tables or documents, keys, indexes.
5. **Deep dive**: the hardest part (e.g. ID generation, feed ranking).
6. **Scale and failure**: replication, sharding, caching, queues, monitoring.

## Example: URL shortener

| Step | Decision |
| --- | --- |
| Requirements | shorten a URL; redirect fast; links last for years |
| Estimate | 100 M new links a month ≈ 40 writes/s; reads maybe 100× more |
| Short code | 7 characters of base62 gives 62⁷ ≈ 3.5 trillion codes |
| Storage | code → long URL in a key-value store or SQL table with an index on code |
| Reads | cache popular codes in Redis; return HTTP 301/302 redirect |
| Scale | stateless app servers behind a load balancer; database replicas |

:::example Estimation
1 million daily users each make 20 requests. Average requests per second?

**Solution.** 20 M / 86,400 ≈ **230 requests/s** (plan for peaks of several times that).
:::

## API design (REST)

| Action | Method and path | Success code |
| --- | --- | --- |
| List orders | GET /api/v1/orders?page=2&limit=20 | 200 |
| Get one order | GET /api/v1/orders/42 | 200 |
| Create order | POST /api/v1/orders | 201 Created |
| Replace / update | PUT or PATCH /api/v1/orders/42 | 200 |
| Delete | DELETE /api/v1/orders/42 | 204 No Content |

| Code | Meaning |
| --- | --- |
| 400 | bad request (invalid input) |
| 401 | not authenticated |
| 403 | authenticated but not allowed |
| 404 | not found |
| 409 | conflict |
| 429 | too many requests (rate limited) |
| 500 | server error |

**Good practice**
- Nouns, plural resources: `/users/7/orders`, not `/getOrdersOfUser`.
- **Idempotent** methods: GET, PUT, DELETE give the same result if repeated; POST does not (use idempotency keys for payments).
- **Versioning** (`/v1/`), **pagination**, filtering and sorting through query parameters.
- **Security**: HTTPS, authentication tokens (OAuth 2.0 / JWT), input validation, rate limiting.
- Consistent JSON errors: `{"error": "invalid_email", "message": "Email is not valid"}`.

Alternatives: **GraphQL** (client asks for exactly the fields it needs), **gRPC** (fast binary calls between services), **webhooks** (server calls you when an event happens).

## Practice

**Q1.** Status code for successfully creating a resource? **Answer: 201.**

**Q2.** Is POST idempotent? **Answer: No.**

**Q3.** What reduces database load for very popular short links? **Answer: a cache (e.g. Redis).**

:::practice mock-interview
Practise system design with the Mock Interview agent.
:::
