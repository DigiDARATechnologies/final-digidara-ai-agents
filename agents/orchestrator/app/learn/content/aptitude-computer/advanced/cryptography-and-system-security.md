---
title: Cryptography, security controls and system security
agent_category: Computer Fundamentals
agent_topic:
- Cryptography Fundamentals
- System Security
- Security Controls
summary: Symmetric and asymmetric encryption, hashing, digital signatures and certificates, TLS, security controls (preventive, detective, corrective), authentication and authorization, and common web attacks with their fixes.
takeaways:
- Symmetric encryption uses one shared key (AES); asymmetric uses a public–private pair (RSA, ECC)
- Hashing is one-way; store passwords as salted slow hashes (bcrypt, Argon2)
- Authentication proves who you are; authorization decides what you may do
---
## Cryptography fundamentals

| | Symmetric | Asymmetric |
| --- | --- | --- |
| Keys | one shared secret key | public key + private key |
| Speed | fast | slow |
| Examples | AES, ChaCha20 (DES is outdated) | RSA, ECC, Diffie–Hellman |
| Use | bulk data | key exchange, signatures |

| Tool | Purpose |
| --- | --- |
| Hash (SHA-256) | fingerprint of data; one-way; detects changes |
| MAC / HMAC | hash with a secret key; proves integrity and origin |
| Digital signature | sign with private key, verify with public key; gives non-repudiation |
| Certificate | a CA vouches that a public key belongs to a site |

:::example Who uses which key?
Asha sends Ravi a secret message and signs it. **Solution.** She **encrypts** with **Ravi's public key** (only Ravi's private key can decrypt) and **signs** with **her private key** (anyone can verify with her public key).
:::

**TLS (HTTPS)** uses asymmetric crypto to agree on a key, then symmetric encryption (AES) for the data, and certificates to prove the server's identity.

## Security controls

| Type | Purpose | Examples |
| --- | --- | --- |
| Preventive | stop attacks | firewalls, MFA, encryption, access control |
| Detective | spot attacks | IDS, logs, SIEM alerts |
| Corrective | recover | backups, patching, incident response |
| Administrative | policies | training, password policy |
| Physical | protect premises | locks, CCTV, badges |

Principles: **least privilege**, **defence in depth**, **separation of duties**, **zero trust** ("never trust, always verify").

## Authentication and authorization

- **Factors**: something you know (password), have (phone, token), are (fingerprint). MFA uses two or more.
- **Authorization models**: RBAC (role-based), ABAC (attribute-based).
- **OAuth 2.0** delegates access; **OpenID Connect** adds login; **JWT** tokens carry signed claims.

## Common attacks and fixes

| Attack | Fix |
| --- | --- |
| SQL injection | parameterised queries |
| Cross-site scripting (XSS) | escape output, Content Security Policy |
| CSRF | anti-CSRF tokens, SameSite cookies |
| Brute force | rate limiting, account lockout, MFA |
| Man-in-the-middle | TLS everywhere, certificate checks |
| Privilege escalation | least privilege, patching |

## Practice

**Q1.** Which algorithm is symmetric: RSA or AES? **Answer: AES.**

**Q2.** Which key verifies a digital signature? **Answer: the signer's public key.**

**Q3.** Best fix for SQL injection? **Answer: parameterised (prepared) queries.**

**Q4.** Is an intrusion detection system preventive or detective? **Answer: Detective.**

:::practice aptitude
Practise security questions in the Aptitude Trainer.
:::
