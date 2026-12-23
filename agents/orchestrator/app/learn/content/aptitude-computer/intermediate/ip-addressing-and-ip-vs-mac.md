---
title: IP addressing, subnetting and IP vs MAC
agent_category: Computer Fundamentals
agent_topic:
- IP Addressing
- Device Identification (IP vs MAC)
summary: IPv4 and IPv6 addresses, address classes, private ranges, subnet masks and CIDR, counting hosts, and the difference between IP and MAC addresses.
takeaways:
- IPv4 is 32 bits (4 octets); IPv6 is 128 bits
- Usable hosts in a subnet = 2^(host bits) − 2
- IP is a logical, changeable network address; MAC is the fixed hardware address of a network card
---
## IPv4 and IPv6

| | IPv4 | IPv6 |
| --- | --- | --- |
| Length | 32 bits | 128 bits |
| Written as | 192.168.1.10 | 2001:db8::1 |
| Addresses | about 4.3 billion | 2¹²⁸ |

## Classes (classful addressing)

| Class | First octet | Default mask | Use |
| --- | --- | --- | --- |
| A | 1–126 | 255.0.0.0 (/8) | very large networks |
| B | 128–191 | 255.255.0.0 (/16) | medium |
| C | 192–223 | 255.255.255.0 (/24) | small |
| D | 224–239 | — | multicast |
| E | 240–255 | — | experimental |

127.x.x.x is **loopback** (127.0.0.1 = this computer).

**Private ranges** (not routed on the internet): 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16. Home routers use **NAT** to share one public IP.

## Subnetting and CIDR

:::formula
/n means the first n bits are the network part
Usable hosts = 2^(32 − n) − 2  (network address and broadcast address are reserved)
:::

:::example Hosts in a /26
**Solution.** Host bits = 6. 2⁶ − 2 = **62 usable hosts**. Mask = 255.255.255.192.
:::

:::example Network and broadcast
Find the network and broadcast address of 192.168.1.75/26.

**Solution.** Block size = 64. 75 lies in 64–127. Network **192.168.1.64**, broadcast **192.168.1.127**, usable 65–126.
:::

## IP vs MAC

| | IP address | MAC address |
| --- | --- | --- |
| Layer | 3 (network) | 2 (data link) |
| Length | 32 or 128 bits | 48 bits, e.g. 3C:52:82:1A:9F:01 |
| Assigned by | network admin or DHCP | manufacturer (burned in) |
| Changes? | yes, by network | normally fixed |
| Used for | routing between networks | delivery within a local network |

**ARP** finds the MAC address for a known IP address on the local network.

## Practice

**Q1.** Class of 172.20.5.1? **Answer: Class B** (and it is a private address).

**Q2.** Usable hosts in a /24? **Answer: 254.**

**Q3.** Which address does a switch use to forward frames? **Answer: MAC address.**

**Q4.** Subnet mask for /27? **Answer: 255.255.255.224.**

:::practice aptitude
Practise networking questions in the Aptitude Trainer.
:::
