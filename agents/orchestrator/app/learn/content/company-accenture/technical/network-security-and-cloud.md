---
title: Accenture network security and cloud
summary: The network security and cloud fundamentals section of the Accenture technical test: security threats and defences, encryption, cloud service and deployment models, and key cloud terms, with practice questions.
takeaways:
- About 10 questions on security and cloud basics; fact-based and quick
- Know the CIA triad, common attacks, encryption types and how to defend against them
- Know IaaS, PaaS, SaaS, public/private/hybrid cloud and the main cloud terms
---
## What to expect

The Accenture technical assessment is reported to include **about 10 questions on network security and cloud fundamentals**. The questions below are written in the Accenture style for practice.

## Security basics

| Term | Meaning |
| --- | --- |
| **CIA triad** | Confidentiality (only the right people see data), Integrity (data is not changed wrongly), Availability (systems work when needed) |
| Authentication | Proving who you are (password, fingerprint) |
| Authorisation | What you are allowed to do after logging in |
| MFA / 2FA | More than one proof of identity, such as a password plus a one-time code |
| Firewall | Filters network traffic by rules |
| VPN | Encrypted tunnel over a public network |
| Encryption | Turning data into unreadable form without the key |

## Common attacks and defences

| Attack | What it is | Defence |
| --- | --- | --- |
| **Phishing** | Fake emails or sites that trick you into giving passwords | Check sender and links; training; MFA |
| **Malware** | Harmful software: virus, worm, trojan, spyware | Antivirus, updates, not opening unknown files |
| **Ransomware** | Encrypts your files and demands payment | Backups, updates, email filtering |
| **DoS / DDoS** | Floods a service with traffic so it stops responding | Traffic filtering, CDNs, rate limiting |
| **SQL injection** | Malicious SQL entered through a form | Parameterised queries, input validation |
| **Man-in-the-middle** | Intercepting data between two parties | HTTPS/TLS, VPN |
| **Brute force** | Trying many passwords | Strong passwords, account lockout, MFA |

| Malware type | Key feature |
| --- | --- |
| Virus | Attaches to a file and spreads when the file runs |
| Worm | Spreads by itself across networks |
| Trojan | Looks like useful software but is harmful |
| Spyware | Secretly collects information |

## Encryption

| Type | Keys | Example |
| --- | --- | --- |
| **Symmetric** | One shared key for encryption and decryption | AES |
| **Asymmetric** | A public key to encrypt, a private key to decrypt | RSA |
| **Hashing** | One-way; cannot be reversed; used to store passwords | SHA-256 |

**Q1.** Which part of the CIA triad does a DDoS attack mainly harm? (a) confidentiality (b) integrity (c) availability

**Answer: (c) availability.** The service stops responding to real users.

**Q2.** An email asks you to "verify your bank account" through a link to a look-alike site. What is this?

**Answer: Phishing.**

**Q3.** Which malware spreads across a network without any user action? (a) virus (b) worm (c) trojan

**Answer: (b) worm.**

**Q4.** Which is the best defence against SQL injection? (a) a stronger password (b) parameterised queries (c) a faster server

**Answer: (b) parameterised queries.**

**Q5.** Passwords should be stored as: (a) plain text (b) encrypted with a shared key (c) salted hashes

**Answer: (c) salted hashes.** Hashing is one-way, and a salt stops identical passwords from having identical hashes.

**Q6.** HTTPS protects data using: (a) FTP (b) TLS (c) DNS

**Answer: (b) TLS.**

## Cloud fundamentals

| Model | You manage | Example |
| --- | --- | --- |
| **IaaS** | Operating system, apps and data; the provider runs the hardware | AWS EC2, Azure Virtual Machines |
| **PaaS** | Only your app and data | Google App Engine, Azure App Service |
| **SaaS** | Nothing; you just use the software | Gmail, Microsoft 365, Salesforce |

| Deployment | Meaning |
| --- | --- |
| Public cloud | Shared infrastructure from a provider (AWS, Azure, Google Cloud) |
| Private cloud | Used by one organisation only |
| Hybrid cloud | A mix of private and public |
| Multi-cloud | Using more than one public cloud provider |

| Term | Meaning |
| --- | --- |
| Virtualisation | Running many virtual machines on one physical server |
| Scalability | Handling more load by adding resources |
| Elasticity | Adding and removing resources **automatically** as demand changes |
| Serverless | Run code without managing servers; pay per execution (AWS Lambda, Azure Functions) |
| Object storage | Store files as objects (Amazon S3, Azure Blob Storage) |
| Region / availability zone | A geographic area / a separate data centre within a region |
| CDN | Servers around the world that deliver content from close to the user |
| Shared responsibility model | The provider secures the cloud; the customer secures what they put in it |

**Q7.** A company uses Gmail for email. Which cloud model is this? (a) IaaS (b) PaaS (c) SaaS

**Answer: (c) SaaS.**

**Q8.** Which term means resources grow and shrink automatically with demand? (a) virtualisation (b) elasticity (c) latency

**Answer: (b) elasticity.**

**Q9.** Under the shared responsibility model, who is responsible for a weak password on a cloud account? (a) the cloud provider (b) the customer

**Answer: (b) the customer.**

**Q10.** Which service runs code without managing servers? (a) AWS Lambda (b) Amazon S3 (c) Amazon EC2

**Answer: (a) AWS Lambda.** S3 is storage and EC2 is virtual machines.

:::tip
Accenture is a major cloud partner of AWS, Microsoft Azure and Google Cloud. Basic cloud knowledge also helps in the interview when you are asked about technology trends.
:::

:::practice mock-interview
Practise explaining security and cloud concepts in the Mock Interview Agent.
:::
