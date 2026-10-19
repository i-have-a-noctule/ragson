---
type: guide
title: Local development setup
description: Step-by-step setup of the Noctule Corp monorepo on a laptop, including ports and the bootstrap command.
tags: [engineering, setup]
status: stable
verified: [{by: human:inés.caldeira, at: 2026-09-20T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Local development setup

## Requirements

- macOS 14 or later, or Ubuntu 24.04.
- Docker Desktop with at least 8 GB of memory allocated.
- Python 3.12 and Go 1.23 (the repository's `.tool-versions` file pins both).
- Access to Keystone Vault, Burrow and the Perch CI project. Request them as described in
  [how to request a software license](../guides/how-to-request-software-license.md).

## Steps

1. Clone the monorepo: `git clone git@git.noctule.example:platform/monorepo.git`.
2. Run `make bootstrap`. It installs the toolchains, starts the local Postgres 16 on port
   **5433** (not 5432, which is reserved for the Docker Desktop default), and loads the
   anonymised fixtures.
3. Start the core services with `make up`. The routing API listens on **localhost:8410**,
   the Myotis API on **localhost:8420**, and Roost on **localhost:8440**.
4. Log in with `make login`. It opens the Burrow browser flow and stores a short-lived token.

## Troubleshooting

- If `make bootstrap` fails with `ERR_PORT_5433_IN_USE`, stop any local Postgres with
  `brew services stop postgresql@16`.
- Fixtures are regenerated on the first Monday of each month. Run `make fixtures-refresh`
  after that date if your data looks stale.
- Never commit a `.env` file. Secrets come from Keystone Vault through `nctl secrets pull`.
