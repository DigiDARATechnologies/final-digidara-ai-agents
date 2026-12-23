---
title: OSI vs TCP/IP models and network protocols
agent_category: Computer Fundamentals
agent_topic:
- OSI vs TCP/IP Models
- Network Protocols
- Web Transmission Protocols
summary: The seven OSI layers and four TCP/IP layers, which protocols and devices work at each layer, TCP versus UDP, and web protocols such as HTTP, HTTPS, FTP, SMTP and DNS with their ports.
takeaways:
- OSI (top to bottom): Application, Presentation, Session, Transport, Network, Data link, Physical
- TCP is reliable and ordered; UDP is fast with no guarantees
- HTTP 80, HTTPS 443, FTP 21, SSH 22, SMTP 25, DNS 53
---
## The two models

| OSI layer | TCP/IP layer | Data unit | Examples |
| --- | --- | --- | --- |
| 7 Application | Application | data | HTTP, FTP, SMTP, DNS |
| 6 Presentation | Application | data | TLS encryption, JPEG, encoding |
| 5 Session | Application | data | session setup, RPC |
| 4 Transport | Transport | segment | TCP, UDP |
| 3 Network | Internet | packet | IP, ICMP, routers |
| 2 Data link | Network access | frame | Ethernet, MAC, switches |
| 1 Physical | Network access | bits | cables, hubs, signals |

:::trick
OSI from layer 1 up: "**P**lease **D**o **N**ot **T**hrow **S**ausage **P**izza **A**way".
:::

## TCP vs UDP

| TCP | UDP |
| --- | --- |
| connection-oriented (3-way handshake: SYN, SYN-ACK, ACK) | connectionless |
| reliable: retransmits lost data | no retransmission |
| ordered delivery | may arrive out of order |
| flow and congestion control | none |
| web, email, file transfer | video calls, gaming, DNS queries, streaming |

## Common protocols and ports

| Protocol | Port | Use |
| --- | --- | --- |
| HTTP | 80 | web pages |
| HTTPS | 443 | secure web (HTTP over TLS) |
| FTP | 20, 21 | file transfer |
| SSH | 22 | secure remote login |
| Telnet | 23 | insecure remote login |
| SMTP | 25 (587) | sending email |
| POP3 | 110 | downloading email |
| IMAP | 143 | syncing email |
| DNS | 53 | name to IP lookup |
| DHCP | 67, 68 | gives devices IP addresses automatically |

## What happens when you open a website

1. **DNS** finds the server's IP address.
2. **TCP** handshake opens a connection (port 443).
3. **TLS** handshake sets up encryption.
4. The browser sends an **HTTP request** (GET /page).
5. The server returns a **response** (status 200 and the HTML).

| Status code | Meaning |
| --- | --- |
| 200 | OK |
| 301 | moved permanently |
| 404 | not found |
| 500 | server error |

## Advanced points

- **Encapsulation**: each layer adds its header going down; headers are removed going up.
- Layer 3 devices (routers) read IP addresses; layer 2 devices (switches) read MAC addresses.
- **HTTP/2** multiplexes many requests on one connection; **HTTP/3** runs over QUIC (UDP-based).
- ARP maps IP addresses to MAC addresses; ICMP carries errors and ping.

## Practice

**Q1.** Which OSI layer handles encryption and data format? **Answer: Presentation.**

**Q2.** Which transport protocol suits live video calls? **Answer: UDP.**

**Q3.** Default port of HTTPS? **Answer: 443.**

**Q4.** Which protocol gives a laptop its IP address when it joins Wi-Fi? **Answer: DHCP.**

:::practice aptitude
Practise networking questions in the Aptitude Trainer.
:::
