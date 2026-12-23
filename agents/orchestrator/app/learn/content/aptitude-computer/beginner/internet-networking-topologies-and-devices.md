---
title: Internet, networking, topologies and devices
agent_category: Computer Fundamentals
agent_topic:
- Internet Basics
- Networking Basics
- Network Topologies & Hardware Devices
summary: How the internet works, types of networks (PAN, LAN, MAN, WAN), network topologies, and devices such as hubs, switches, routers and modems.
takeaways:
- LAN covers a building; WAN covers countries; the internet is the largest WAN
- A switch connects devices within a network; a router connects different networks
- Star is the most common topology: one central switch, easy to manage
---
## Internet basics

| Term | Meaning |
| --- | --- |
| Internet | the global network of networks |
| WWW | web pages linked by hyperlinks, on top of the internet |
| ISP | company that gives internet access |
| URL | web address, e.g. https://example.com/page |
| DNS | turns names (example.com) into IP addresses |
| Browser | software to view web pages |

## Types of network

| Type | Range | Example |
| --- | --- | --- |
| PAN | a few metres | Bluetooth earbuds |
| LAN | a building or campus | office Wi-Fi |
| MAN | a city | cable TV network |
| WAN | countries | the internet |

## Topologies

| Topology | Shape | Plus | Minus |
| --- | --- | --- | --- |
| Bus | one shared cable | cheap | one cable fault stops all |
| Star | all to a central switch | easy to add and fix | centre is a single point of failure |
| Ring | each to two neighbours | orderly traffic | one break can stop the ring |
| Mesh | every device to many others | very reliable | many cables: n(n − 1)/2 for full mesh |
| Tree | stars joined in a hierarchy | scalable | depends on the root |
| Hybrid | a mix | flexible | complex |

## Network devices

| Device | OSI layer | Job |
| --- | --- | --- |
| Hub | 1 (physical) | repeats data to all ports |
| Repeater | 1 | boosts a weak signal |
| Switch | 2 (data link) | sends frames only to the right device by MAC address |
| Bridge | 2 | joins two LAN segments |
| Router | 3 (network) | forwards packets between networks by IP address |
| Gateway | up to 7 | connects networks using different protocols |
| Modem | 1 | converts digital to analog signals and back |
| Access point | 2 | gives wireless access to a wired LAN |

:::example Hub or switch?
**Q.** Why are switches preferred to hubs? **Answer.** A hub sends every frame to every port, wasting bandwidth and causing collisions; a switch sends each frame only to its destination.
:::

## Practice

**Q1.** Which device works at the network layer? **Answer: Router.**

**Q2.** Cables needed for a full mesh of 5 computers? **Answer: 10.**

**Q3.** What does DNS do? **Answer: converts domain names into IP addresses.**

:::practice aptitude
Practise networking questions in the Aptitude Trainer.
:::
