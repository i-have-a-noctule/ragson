English · [Español](README.es.md)

# rag-architectures

Monorepo to run and **compare RAG architectures** on OKF knowledge bases.

## Purpose

The core purpose of the project is to let the user compare, as easily as possible,
different RAG pipeline configurations on the same testset. Comparing includes:

- **Different architectures** against each other: simple, hybrid BM25, hybrid with rerank, evidence judge,
  knowledge graph and agentic, each with optional query enrichment
  techniques.
- **The same architecture with another configuration**: another way to split the knowledge
  (chunking and index), another number of candidates, another number of passages that reach the agent,
  another minimum similarity threshold for a passage to be sent to the model, other models.
- **One change at a time**: the user fixes a baseline configuration and varies a single parameter
  (for example `top_k` from 3 to 10) to see its effect in isolation.

Each comparison must answer, without manual work: which configuration is better and on which metrics
(recall, context precision, groundedness, correctness, hallucination), how long each stage
of the pipeline takes (embedding, search, ranking, LLM steps, answer), how much it costs, and why a
case failed or was slow. The first section of the console, **Experiments**, is the
core of the product: every UI decision is measured by how easy it makes this comparison.

| Path | Package | What it is |
|---|---|---|
| `packages/rag-sdk` | `rag-sdk` (`rag_sdk`) | Open-source SDK: interchangeable RAG primitives (retrievers, rerankers, chunkers, stores, models, strategies, evaluation) and test fakes in `rag_sdk.testing` |
| `apps/server` | `rag-server` (`rag_server`) | FastAPI API that runs and evaluates strategies on top of the SDK; see [apps/server/README.md](apps/server/README.md) |
| `apps/web-frontend-ui` | `web-frontend-ui` | Vite + TanStack Router/Query UI to compare strategies; in development it proxies `/api` to the server |

Python is managed with a **uv** workspace (root `pyproject.toml`) and JavaScript with a
**pnpm** workspace (`pnpm-workspace.yaml`). The local infrastructure (stores)
is in `docker-compose.yml`; `.env`, `data/` and `evaluation_testsets/` live at the root
because the server runs from here.

## Getting started

Requirements: Python 3.12+, uv, Node 22.12+, pnpm 10, Docker.

```bash
cp .env.example .env                 # OPENROUTER_API_KEY
cp apps/web-frontend-ui/.env.example apps/web-frontend-ui/.env
make install                         # uv sync + pnpm install
make infra-up                        # Qdrant + Memgraph + PostgreSQL
make dev                             # backend :8000 + frontend :5174 in one terminal
```

To start them separately: `make dev-server` (http://localhost:8000) and `make dev-web` (http://localhost:5174).

## First access and admin account

The console and the API require an admin session. Only `/health` and `/auth/*` are public.
There is a single admin account.

### Create the first user

1. Start the project with `make dev` (or `make dev-server` and `make dev-web`).
2. If there is no admin yet, the server prints a block like this one in its terminal:

   ```text
   ════════════════════════════════════════════════════════════════
    Ragson has no admin yet.
    Open http://localhost:5174/setup and enter this setup token:

        7c1e0b9a4f2d4e61a3b8c5d7e9f01234

    The token works once. A restart prints a new one.
   ════════════════════════════════════════════════════════════════
   ```

3. Open http://localhost:5174. The console takes you to `/setup`.
4. Paste the token, choose a username and a password, and press **Create admin account**:
   - Username: 3 to 64 letters, digits, dots, hyphens or underscores.
   - Password: 12 to 72 characters (72 bytes in UTF-8; an accented letter counts as two).
5. The console creates the admin, signs you in and opens **Experiments**.

About the setup token:

- It works only once and lives only in the process memory; it is never written to disk or to the
  logs. After the admin is created it stops working.
- Every server restart, and every `--reload` when you save code, prints a new
  token and invalidates the previous one. If `/setup` says "Wrong setup token", copy the last block from the
  terminal.
- Use a single uvicorn worker (no `--workers`) until the admin is created: each worker
  prints its own token.

### Sign in and sign out

- `/sign-in` asks for the username and the password. The session is an HttpOnly cookie valid for 7 days that
  the server renews while you use the console. If a session expires, the console goes back to
  `/sign-in` and, after you sign in, returns you to the screen where you were.
- The account row is at the foot of the sidebar (initial, username and ⋮). Its menu has:
  - **Change password**: opens `/account/password`. This browser keeps its session and
    the other browsers lose it.
  - **Sign out**: ends the session in every browser.

### Forgotten password

Run from the repository root:

```bash
make admin-reset-password
```

The command asks for the new password twice (without showing it), saves it and ends the session in
every browser. There is no need to restart the server. Never pass the password as an
argument or as an environment variable.

### Where it is stored

| File | Contents |
|---|---|
| `data/providers.sqlite3` | Table `admin_account`: username, bcrypt hash of the password and session version |
| `data/auth/session-signing.key` | Key that signs the session cookies (created on first start, mode 0600) |
| `data/auth/secrets-master.key` | Key that encrypts the secrets saved from the UI, if `PROVIDER_SECRETS_MASTER_KEYS` is empty |

Back up `data/providers.sqlite3` and `data/auth/` together. If you delete `session-signing.key`,
every session ends. If you delete `secrets-master.key` without
`PROVIDER_SECRETS_MASTER_KEYS`, the secrets saved from the UI can no longer be read.

### Scripts and optional variables

- To call the API from a script, set `ADMIN_API_TOKEN` in `.env` and send
  `Authorization: Bearer <token>`. The Vite proxy no longer adds any token.

  ```bash
  curl -H "Authorization: Bearer $ADMIN_API_TOKEN" http://localhost:8000/experiments
  ```

- `SESSION_SIGNING_KEY` replaces the `session-signing.key` file.
- `SESSION_LIFETIME_DAYS` changes the length of the remembered session (7 by default).
- `SESSION_UNREMEMBERED_HOURS` changes the length of the session without "Remember this device"
  (24 by default, from 1 to 168). That session lives in a browser cookie and is not renewed.
- `TRUSTED_ORIGINS` (JSON list) adds origins accepted for writes when the browser does not
  send `Sec-Fetch-Site`. By default: `http://localhost:5174` and `http://127.0.0.1:5174`.
- `AUTH_DIRECTORY` changes the folder of the keys (`./data/auth` by default).

## Commands

| Command | What it does |
|---|---|
| `make admin-reset-password` | asks for a new admin password and ends every session |
| `make test` / `make test-sdk` / `make test-server` | pytest for everything, only the SDK or only the server |
| `make lint` | ruff, ruff format --check, pyright and import-linter |
| `make format` | ruff --fix + ruff format |
| `make build-web` | production build of the frontend |
| `make check-prompt` | checks that the frontend answer prompt matches the SDK one |
| `make check` | lint + tests + frontend build |

## License

Ragson is licensed under the GNU Affero General Public License v3.0. See [LICENSE](LICENSE).
