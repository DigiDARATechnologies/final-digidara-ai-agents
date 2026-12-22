---
title: Cloud computing, web technologies and virtualization
agent_category: Computer Fundamentals
agent_topic:
- Cloud Computing Basics
- Web Technologies
summary: Cloud service and deployment models, virtual machines versus containers, cloud architecture building blocks, and the web stack — HTML, CSS, JavaScript, client–server, REST and cookies.
takeaways:
- IaaS gives servers, PaaS gives a platform to deploy code, SaaS gives finished software
- A hypervisor runs virtual machines; containers share the host OS kernel and start faster
- Front end runs in the browser; back end runs on the server and talks to the database
---
## Cloud service models

| Model | You manage | Provider manages | Examples |
| --- | --- | --- | --- |
| IaaS | OS, runtime, apps, data | hardware, network, virtualization | AWS EC2, Azure VMs |
| PaaS | apps and data | everything below | Heroku, Google App Engine |
| SaaS | only your use of it | everything | Gmail, Microsoft 365, Zoom |

| Deployment | Meaning |
| --- | --- |
| Public | shared provider infrastructure (AWS, Azure, GCP) |
| Private | one organisation only |
| Hybrid | mix of private and public |
| Community | shared by organisations with common needs |

**Key features:** on-demand self-service, elasticity (scale up and down), pay-as-you-go, resource pooling, broad network access.

## Virtualization

| | Virtual machine | Container |
| --- | --- | --- |
| Runs on | a hypervisor | the host OS's container engine |
| Includes | a full guest OS | only the app and its libraries |
| Size | GBs | MBs |
| Start time | minutes | seconds |
| Isolation | strong | good, shares the kernel |

Hypervisors: **Type 1** (bare metal: VMware ESXi, Hyper-V, KVM) and **Type 2** (on top of an OS: VirtualBox, VMware Workstation).

## Cloud architecture building blocks

| Block | Purpose |
| --- | --- |
| Load balancer | spreads requests over many servers |
| Auto-scaling group | adds or removes servers with demand |
| Object storage | files and backups (S3, Blob storage) |
| Managed database | database without managing servers |
| CDN | serves static files from locations near users |
| Serverless functions | run code on events, pay per run (AWS Lambda) |
| Regions and availability zones | spread systems to survive data-centre failures |

## Web technologies

| Layer | Technology |
| --- | --- |
| Structure | HTML |
| Style | CSS |
| Behaviour | JavaScript (React, Angular, Vue) |
| Server | Python (Flask, Django), Node.js, Java (Spring) |
| Data | SQL or NoSQL database |

- **Client–server**: the browser (client) sends requests; the server sends responses.
- **REST API**: resources at URLs, using GET (read), POST (create), PUT/PATCH (update), DELETE.
- **JSON**: the usual data format for APIs.
- **Cookies** store small data in the browser (e.g. a session ID); **sessions** keep state on the server.

## Practice

**Q1.** Gmail is which cloud model? **Answer: SaaS.**

**Q2.** Which starts faster, a VM or a container? **Answer: a container.**

**Q3.** Which HTTP method creates a new resource in REST? **Answer: POST.**

**Q4.** What spreads incoming traffic across servers? **Answer: a load balancer.**

:::practice aptitude
Practise cloud and web questions in the Aptitude Trainer.
:::
