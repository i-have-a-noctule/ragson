# rag-architectures

Monorepo para ejecutar y **comparar arquitecturas RAG** sobre bases de conocimiento OKF.

| Ruta | Paquete | Qué es |
|---|---|---|
| `packages/rag-sdk` | `rag-sdk` (`rag_sdk`) | SDK open source: primitivas RAG intercambiables (retrievers, rerankers, chunkers, stores, modelos, estrategias, evaluación) y fakes para tests en `rag_sdk.testing` |
| `apps/server` | `rag-server` (`rag_server`) | API FastAPI que ejecuta y evalúa estrategias sobre el SDK — ver [apps/server/README.md](apps/server/README.md) |
| `apps/web-frontend-ui` | `web-frontend-ui` | UI Vite + TanStack Router/Query para comparar estrategias; en desarrollo hace de proxy de `/api` hacia el servidor |

Python se gestiona con un workspace de **uv** (`pyproject.toml` raíz) y JavaScript con un
workspace de **pnpm** (`pnpm-workspace.yaml`). La infraestructura local (stores y Langfuse)
está en `docker-compose.yml`; `.env`, `data/` y `evaluation_datasets/` viven en la raíz
porque el servidor se ejecuta desde aquí.

## Puesta en marcha

Requisitos: Python 3.11+, uv, Node 22.12+, pnpm 10, Docker.

```bash
cp .env.example .env                 # OPENROUTER_API_KEY y secretos de Langfuse
cp apps/web-frontend-ui/.env.example apps/web-frontend-ui/.env
make install                         # uv sync + pnpm install
make infra-up                        # Neo4j + Chroma + Langfuse
make dev                             # backend :8000 + frontend :5174 en una terminal
```

Para levantarlos por separado: `make dev-server` (http://localhost:8000) y `make dev-web` (http://localhost:5174).

## Comandos

| Comando | Qué hace |
|---|---|
| `make test` / `make test-sdk` / `make test-server` | pytest de todo, solo del SDK o solo del servidor |
| `make lint` | ruff, ruff format --check, pyright e import-linter |
| `make format` | ruff --fix + ruff format |
| `make build-web` | build de producción del frontend |
| `make check-prompt` | comprueba que el prompt de respuesta del frontend coincide con el del SDK |
| `make check` | lint + tests + build del frontend |
