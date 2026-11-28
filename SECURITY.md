# Security Policy

## Reporting a vulnerability

**Please do not report security vulnerabilities through public issues or pull requests.**

Use [GitHub's private vulnerability reporting](https://github.com/DevvGwardo/hermes-duet/security/advisories/new) to submit a report. You'll receive an acknowledgment within 48 hours and a detailed response within 5 business days.

Please include:

- A description of the vulnerability and its potential impact
- Steps to reproduce or a proof of concept
- The version or commit you tested against

## Supported versions

Only the latest release on `main` receives security fixes. There are no LTS or backport branches.

## Security model

Hermes Duet controls an agent that can run commands on your machine. The [README's Security section](README.md#security) documents the full threat model, including:

- Network binding and pairing
- Approval gate design (instruction-based, not a sandbox)
- Payment card issuance guardrails
- Upload and deliverable sandboxing
- Webhook isolation

## Disclosure policy

We follow [coordinated disclosure](https://en.wikipedia.org/wiki/Coordinated_vulnerability_disclosure). We'll work with you on a fix and credit you in the advisory unless you prefer anonymity.
