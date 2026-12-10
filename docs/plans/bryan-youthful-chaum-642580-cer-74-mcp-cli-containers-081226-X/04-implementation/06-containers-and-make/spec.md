# Containers and make

| | |
|---|---|
| **What changes** | `make up` builds and starts Qdrant, the server, the web UI and the MCP server in containers. `make dev` also starts the MCP server on the host. |
| **Who notices** | Every user: one command starts the whole product, and the default vector store is Qdrant. |
| **Files** | 7 new · 4 edited · 0 deleted |
| **Depends on** | [Agent package](../03-agent-package/spec.md), [MCP tools](../04-mcp-tools/spec.md) |

## Today → Proposed

**Today.** `make dev` starts Chroma and Neo4j in Docker, and the server and the web UI on the host. No image of the app exists. The user writes `ADMIN_API_TOKEN` by hand.

**Proposed.** `make up` starts the container stack on `127.0.0.1:8080` (UI) and `127.0.0.1:8765` (MCP). Qdrant is the default vector store for both ways. `scripts/ensure-env.sh` creates `.env` and the admin token.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `docker/server.Dockerfile` | `NEW` | `+21` | Python 3.12 slim, uv, `uv sync --frozen --no-dev --package rag-server`, uvicorn on `0.0.0.0:8000`, one worker. |
| `docker/web.Dockerfile` | `NEW` | `~+20` | Node 22 + pnpm build stage, Caddy 2 runtime with `dist/`. |
| `docker/agent.Dockerfile` | `NEW` | `~+18` | Python 3.12 slim, uv, `uv sync --frozen --no-dev --package ragson-agent`, `ragson-mcp`. |
| `docker/Caddyfile` | `NEW` | `~+12` | `/api/*` → `server:8000` with the prefix stripped; every other path → `index.html`. |
| `.dockerignore` | `NEW` | `~+15` | Leaves out `data/`, `node_modules/`, `.venv/`, `.git/`, `docs/`, `.env`. |
| `scripts/ensure-env.sh` | `NEW` | `~+30` | Copies `.env.example` to `.env` when missing, fills an empty `ADMIN_API_TOKEN`, creates `data/inbox`. |
| `docker-compose.yml` | `EDIT` | `~+95 −20` | Qdrant without a profile; Chroma `chroma`, Neo4j `graph`; Weaviate on host port 8081; services `server`, `web`, `mcp` in profile `app`. |
| `.env.example` | `EDIT` | `~+20 −6` | Qdrant as the default store, `ADMIN_API_TOKEN`, `RAGSON_*` variables, the CER-102 batch settings. |
| `scripts/dev-check.sh` | `EDIT` | `~+55 −4` | MCP port in `ports`; new `stack-ports` and `stack-ready` actions. |
| `Makefile` | `EDIT` | `+19 −2` | `up`, `down`, `logs`, `dev-mcp`; `install` and `dev` call `ensure-env.sh`. |

## Steps

### Unit 14 — `build(docker): add images for the server, the web ui and the agent`

- [ ] **44. Write the server image.** Copy only the workspace files that `uv sync` needs. Set `WORKDIR /app`, because the settings read `./data` and `./evaluation_testsets` from the working folder.
    - *Done when* `docker build -f docker/server.Dockerfile .` succeeds.
- [ ] **45. Write the web image and the Caddyfile.** Build with `pnpm --filter web-frontend-ui build`. Serve `dist/` with a fallback to `index.html` for the client routes.
    - *Done when* `/experiments/abc` loads the app and `/api/health` reaches the server.
- [ ] **46. Write the agent image and `.dockerignore`.**
    - *Done when* the agent image is smaller than 300 MB.

> [!WARNING]
> Measure the server image before the next unit. `rag-sdk[all]` pulls `sentence-transformers` and torch; on Linux the default torch wheel brings CUDA (several GB). If it does, add the PyTorch CPU index for `torch` with `uv add`, not by hand.

### Unit 15 — `build(compose): run the full stack with qdrant as the default store`

- [ ] **47. Rework the compose services.** Remove the `qdrant` profile and bind `127.0.0.1:6333`. Move Chroma to profile `chroma` and Neo4j to profile `graph`. Move Weaviate to host port 8081.
    - *Done when* `docker compose up -d --wait` starts only Qdrant.
- [ ] **48. Add the app services.** `server`, `web` and `mcp` in profile `app`, with the environment in Changes. Publish only `web` (`127.0.0.1:8080`) and `mcp` (`127.0.0.1:8765`).
    - *Done when* `docker compose --profile app up -d --wait` reports every service healthy.
- [ ] **49. Update `.env.example`.** Set `QDRANT_URL=http://localhost:6333` and `VECTOR_STORE_CONNECTION_ID=env:qdrant`. Add `ADMIN_API_TOKEN=` (filled by `ensure-env.sh`) and the `RAGSON_*` variables. Keep `CHROMA_*` commented.
    - *Done when* a fresh `.env` makes `GET /infrastructure/defaults` report `env:qdrant` for the vector store.

> [!WARNING]
> Rebase on CER-102 before this unit merges. CER-102 deletes the `mongodb` service and its volume, and adds the `EMBEDDING_BATCH_*` settings to `.env.example`.

> [!WARNING]
> Do not rename the compose project `rag-backend`. A new name orphans the existing volumes, and `qdrant_data` keeps the existing name.

### Unit 16 — `build(make): add make up and start the mcp server in make dev`

- [ ] **50. Write `ensure-env.sh`.** Generate the token with `python3 -c "import secrets; print(secrets.token_urlsafe(32))"`. Never print the token.
    - *Done when* two runs give the same `.env`, and the first run fills `ADMIN_API_TOKEN`.
- [ ] **51. Extend `dev-check.sh`.** `ports` also checks 8765. `stack-ports` refuses to start when 8000 or 5174 listen (a `make dev` runs) or when 8080 or 8765 listen. `stack-ready` waits for `http://localhost:8080/api/health`. It prints the UI URL, the MCP registration command and, when `GET /api/auth/session` says `setup_required`, the line `Run: uv run ragson setup`.
    - *Done when* `make up` ends with the three lines and a ready status.
- [ ] **52. Add the make targets.** Edit the `Makefile` as in Changes.
    - *Done when* `make dev` serves the MCP at `http://127.0.0.1:8765/mcp` beside the API and the UI.

## Changes

> [!NOTE]
> Snippets are orientative.

### `Makefile`

```diff
--- a/Makefile
+++ b/Makefile
@@ -5,1 +5,1 @@
-.PHONY: install infra-up infra-down dev dev-server dev-web dev-ready build-web admin-reset-password test test-sdk test-server bench-experiments lint format check-api-contract check-judge refresh-model-benchmarks check
+.PHONY: install infra-up infra-down up down logs dev dev-server dev-web dev-mcp dev-ready build-web admin-reset-password test test-sdk test-server bench-experiments lint format check-api-contract check-judge refresh-model-benchmarks check
@@ -7,4 +7,5 @@
 install:
 	uv sync
 	pnpm install
 	git config core.hooksPath .githooks
+	@scripts/ensure-env.sh
@@ -18,7 +19,23 @@
 dev:
+	@scripts/ensure-env.sh
 	@scripts/dev-check.sh ports
 	@$(MAKE) --no-print-directory infra-up
-	@$(MAKE) --no-print-directory -j3 dev-server dev-web dev-ready
+	@$(MAKE) --no-print-directory -j4 dev-server dev-web dev-mcp dev-ready
 
 dev-ready:
 	@scripts/dev-check.sh ready
+
+dev-mcp:
+	RAGSON_WEB_URL=http://localhost:5174 RAGSON_API_URL=http://127.0.0.1:8000 uv run ragson-mcp
+
+up:
+	@scripts/ensure-env.sh
+	@scripts/dev-check.sh stack-ports
+	docker compose --profile app up -d --build --wait
+	@scripts/dev-check.sh stack-ready
+
+down:
+	docker compose --profile app down
+
+logs:
+	docker compose --profile app logs -f $(SERVICE)
```

> [!DECISION]
> `make down` stops the containers and keeps the volumes. Nothing in `make` deletes data.

### `docker/server.Dockerfile` (new)

```diff
--- /dev/null
+++ b/docker/server.Dockerfile
@@ -0,0 +1,21 @@
+FROM python:3.12-slim
+COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /bin/uv
+ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv
+WORKDIR /app
+
+COPY pyproject.toml uv.lock .python-version ./
+COPY packages/rag-sdk/pyproject.toml packages/rag-sdk/pyproject.toml
+COPY apps/server/pyproject.toml apps/server/pyproject.toml
+COPY apps/agent-interface/pyproject.toml apps/agent-interface/pyproject.toml
+RUN uv sync --frozen --no-dev --no-install-workspace --package rag-server
+
+COPY packages/rag-sdk packages/rag-sdk
+COPY apps/server apps/server
+RUN uv sync --frozen --no-dev --package rag-server
+
+ENV PATH="/opt/venv/bin:$PATH" HF_HOME=/app/data/huggingface
+EXPOSE 8000
+HEALTHCHECK --interval=10s --timeout=5s --start-period=120s --retries=12 \
+  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')"
+# One worker: the setup token and every job registry live in the memory of the process.
+CMD ["uvicorn", "rag_server.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
```

### `docker-compose.yml`

```yaml
  qdrant:
    image: qdrant/qdrant:v1.19.0
    container_name: rag-qdrant
    ports:
      - "127.0.0.1:6333:6333"
    volumes:
      - qdrant_data:/qdrant/storage
    healthcheck: ...

  server:
    build: { context: ., dockerfile: docker/server.Dockerfile }
    container_name: ragson-server
    profiles: ["app"]
    env_file: .env
    environment:
      ENVIRONMENT: production
      QDRANT_URL: http://qdrant:6333
      NEO4J_URI: bolt://neo4j:7687
      TRUSTED_ORIGINS: '["http://localhost:8080","http://127.0.0.1:8080"]'
    volumes:
      - ./data:/app/data
      - ./evaluation_testsets:/app/evaluation_testsets
    depends_on:
      qdrant: { condition: service_healthy }

  web:
    build: { context: ., dockerfile: docker/web.Dockerfile }
    container_name: ragson-web
    profiles: ["app"]
    ports:
      - "127.0.0.1:8080:8080"
    depends_on:
      server: { condition: service_healthy }

  mcp:
    build: { context: ., dockerfile: docker/agent.Dockerfile }
    container_name: ragson-mcp
    profiles: ["app"]
    env_file: .env
    environment:
      RAGSON_API_URL: http://server:8000
      RAGSON_WEB_URL: http://localhost:8080
      RAGSON_INBOX_DIRECTORY: /inbox
      RAGSON_MCP_HOST: 0.0.0.0
    ports:
      - "127.0.0.1:8765:8765"
    volumes:
      - ./data/inbox:/inbox:ro
    depends_on:
      server: { condition: service_healthy }
```

> [!DECISION]
> The `TRUSTED_ORIGINS` value of the server names port 8080 first, so the setup banner prints the URL of the container UI.

```mermaid diff [Default stack]
 flowchart LR
-  Dev[make dev] --> Chroma[(Chroma :8010)]
-  Dev --> Neo4j[(Neo4j)]
+  Dev[make dev] --> Qdrant[(Qdrant :6333)]
+  Up[make up] --> Qdrant
+  Up --> Server[server] & Web[web :8080] & MCP[mcp :8765]
+  Graph[--profile graph] -.-> Neo4j[(Neo4j)]
```

### `docker/Caddyfile` (new)

```text
:8080 {
	handle_path /api/* {
		reverse_proxy server:8000
	}
	handle {
		root * /srv
		try_files {path} /index.html
		file_server
	}
}
```
