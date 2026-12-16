# Security policy

## Report a vulnerability

Do not open a public issue for a security problem. Report it privately through [GitHub security advisories](https://github.com/i-have-a-noctule/ragson/security/advisories/new). Include the steps to reproduce it, the version or commit, and what an attacker can do with it.

We answer each report and tell you when the fix is released.

## Supported versions

Only the latest release gets security fixes.

## What Ragson is

Ragson is a local, single-user tool. It runs on your machine in Docker, with `docker compose up`, and it is not designed to be exposed to the internet. This defines what we treat as a vulnerability.

In scope:

- A bypass of the admin session or of the setup token.
- A way to read the provider keys or the admin token through the console, the API or the MCP server.
- A port of the local stack that accepts connections from other machines. Every port in `docker-compose.yml` binds to `127.0.0.1`.
- A file upload that writes outside `data/`, or that runs code.
- A secret that is written to a log or to a trace.

Out of scope:

- Problems that need the stack to be exposed to a network, against the documentation.
- Problems in the model providers or the stores themselves. Report those to their vendors.
