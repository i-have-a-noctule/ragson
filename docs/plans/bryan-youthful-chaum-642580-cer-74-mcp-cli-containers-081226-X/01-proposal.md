# CER-74: MCP server, CLI and a container stack for Ragson

> "Finally, an agent can run forty RAG experiments while you sleep. It still cannot read your API key. Someone had to keep a little dignity."
> - El Barto

## Overview

**Request**: Linear issue CER-74, "MCP Server or CLI". Let users and agents do every action of the web UI through an MCP server. Give agents the URLs of the UI (track an experiment, read its results). Keep secrets out of the agent: a CLI command takes them from the user. Run front, back and MCP from one `make` command, in containers, as ARTEX does.

**Created**: 2026-12-08

## What

- A new workspace package `apps/agent-interface` (`ragson-agent`). It holds two commands:
  - `ragson-mcp`: a FastMCP 4 server on Streamable HTTP at `http://localhost:8765/mcp`.
  - `ragson`: a Typer CLI for the actions that need a person: the first admin and connections with secrets.
- About 55 hand-written MCP tools that cover every capability of the web UI. Each tool that creates or tracks work returns the UI URL.
- A new server endpoint pair: `GET /experiments/{id}/report` and `GET /experiments/{id}/duel`. The server now computes the progress, the verdict, the tournament and the quality frontier. The web UI and the MCP both read them.
- Docker images for the server, the web UI (static build behind Caddy) and the agent package. One compose file starts the whole stack with `make up`.
- Qdrant becomes the default vector store. SQLite stays the app database and FTS5 the lexical store. Neo4j starts with the `graph` profile.

## Why

The core of the product is the comparison of RAG configurations. Today only a person in the browser can run one. An agent can now build a knowledge base, an index, a testset and a tournament, read the verdict, and send the user to the screen that shows it. The secrets stay with the user, and one command starts the whole product.

## Impact

- **Server:** two read endpoints and one new application folder `application/experiment_reports/`. The setup token is also written to `data/auth/setup-token`.
- **Web UI:** the Experiments result screen reads the report endpoint. About 650 lines of result logic leave `features/experiments/model/`.
- **New package:** `apps/agent-interface` with the MCP server and the CLI. It never imports `rag_server`. It calls the HTTP API with the `ADMIN_API_TOKEN` bearer token.
- **Tooling:** three Dockerfiles, a Caddyfile, a new compose layout, `scripts/ensure-env.sh`, new `make up`/`make down`/`make logs`, and `make dev` also starts the MCP server.

## Flow

```mermaid
flowchart LR
  User((User)) -->|browser :8080| Caddy
  Agent((Agent)) -->|MCP :8765| MCP[ragson-mcp]
  User -->|terminal| CLI[ragson CLI]
  Caddy -->|/api| Server[rag_server :8000]
  MCP -->|Bearer ADMIN_API_TOKEN| Server
  CLI -->|:8080/api + Bearer| Caddy
  Server --> Qdrant[(Qdrant)]
  Server --> SQLite[(./data SQLite + FTS5)]
  Server -.->|profile graph| Neo4j[(Neo4j)]
  MCP -->|reads| Inbox[./data/inbox]
```

```services
service Agent "Claude Code or another MCP client"
service MCP "ragson-mcp"
service Server "rag_server"
  state experiments = 0
service User "The person"

start "The agent compares two architectures"
  > The provider key is missing.

step "The agent asks for a connection"
  Agent -> MCP: prepare_provider_connection(openai)
  MCP -> Agent: "ragson providers add openai --capability llm"
  > The agent shows the command. It never sees the key.

step "The user enters the key"
  User -> Server: ragson providers add (hidden prompt)

step "The agent starts the experiment"
  Agent -> MCP: create_experiment(contenders)
  MCP -> Server: POST /experiments
  Server.experiments = 1
  MCP -> Agent: experiment_id, tracking_url, results_url

step "The agent reads the result"
  Agent -> MCP: get_experiment(id)
  MCP -> Server: GET /experiments/{id}/report
  MCP -> Agent: progress, verdict, standings, results_url
```

## Watch out

> [!WARNING]
> Rebase on CER-102 before the PR. CER-102 removes MongoDB and changes `docker-compose.yml`, `.env.example` and `apps/server/pyproject.toml`.

> [!WARNING]
> Tell existing users that the default vector store changes from Chroma to Qdrant. The first boot re-embeds each default index, which costs provider money and time.

> [!WARNING]
> Do not run `make up` and `make dev` at the same time. Both use `./data`, and SQLite accepts one writer.

> [!WARNING]
> Keep the MCP port bound to `127.0.0.1`. The MCP server has no authentication of its own, and it holds the admin token.
