---
title: Advanced networking
agent_category: Computer Fundamentals
agent_topic:
- Advanced Networking
summary: Routing protocols (RIP, OSPF, BGP), VLANs, NAT, TCP congestion control, sliding windows, CDN and DNS internals, VPNs and software-defined networking.
takeaways:
- RIP uses hop count; OSPF uses link state and costs; BGP routes between internet providers
- TCP congestion control: slow start, congestion avoidance, fast retransmit
- Throughput limit of a TCP window = window size ÷ round-trip time
---
## Routing protocols

| Protocol | Type | Metric | Scope |
| --- | --- | --- | --- |
| RIP | distance vector | hop count (max 15) | small networks |
| OSPF | link state (Dijkstra) | cost (bandwidth) | inside an organisation |
| BGP | path vector | policies, AS path | between autonomous systems (the internet) |

**Static routing** is set by hand; **dynamic routing** adapts to failures.

## Switching and addressing

- **VLAN**: splits one physical switch into separate logical networks (e.g. HR and Engineering).
- **NAT**: many private addresses share one public IP; PAT uses port numbers to tell them apart.
- **Subnetting / supernetting (CIDR)**: split or combine address blocks to save addresses and shrink routing tables.

## TCP in depth

| Mechanism | Purpose |
| --- | --- |
| Sliding window | sender may have several unacknowledged segments in flight |
| Flow control | receiver's window stops it being overwhelmed |
| Slow start | congestion window doubles each round trip until a threshold |
| Congestion avoidance | then grows by one segment per round trip |
| Fast retransmit | resend after 3 duplicate ACKs, without waiting for a timeout |

:::formula
Maximum throughput ≈ window size ÷ round-trip time (RTT)
Bandwidth–delay product = bandwidth × RTT (data "in the pipe")
:::

:::example Window limit
Window 64 KB, RTT 100 ms. Maximum throughput?

**Solution.** 64 KB / 0.1 s = 640 KB/s ≈ **5 Mbps** — even on a faster link. Larger windows (window scaling) fix this.
:::

## DNS and CDN internals

- DNS resolution: browser cache → OS → recursive resolver → root server → TLD server (.com) → authoritative server.
- Record types: **A** (IPv4), **AAAA** (IPv6), **CNAME** (alias), **MX** (mail), **TXT**, **NS**.
- A **CDN** caches content at edge servers close to users; DNS or anycast sends users to the nearest edge.

## Secure and modern networks

| Technology | Idea |
| --- | --- |
| VPN (IPsec, WireGuard) | encrypted tunnel over the internet |
| SDN | central controller programs the switches (control plane separated from data plane) |
| QoS | prioritises voice and video traffic |
| IPv6 transition | dual stack, tunnelling |

## Practice

**Q1.** Which protocol routes traffic between internet providers? **Answer: BGP.**

**Q2.** Which DNS record points a domain to an IPv6 address? **Answer: AAAA.**

**Q3.** After 3 duplicate ACKs, what does TCP do? **Answer: Fast retransmit of the missing segment.**

:::practice aptitude
Practise networking questions in the Aptitude Trainer.
:::
