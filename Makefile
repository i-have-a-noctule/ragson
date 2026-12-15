export PYTHONPATH := packages/sdk/src:apps/server/src

WEB := pnpm --filter console
# ragson-cli has its own lock and venv; PYTHONPATH is cleared so it never sees ragson_server.
AGENT_DIRECTORY := apps/cli
AGENT := PYTHONPATH= uv run --project $(AGENT_DIRECTORY)
AGENT_TOOLS := cd $(AGENT_DIRECTORY) && PYTHONPATH= uv run

.PHONY: install logo infra-up infra-down up down logs dev dev-server dev-web dev-mcp dev-ready build-web admin-reset-password test test-sdk test-server test-agent bench-experiments lint format check-api-contract check-judge refresh-model-benchmarks build-benchmarks check

install:
	uv sync
	uv sync --project $(AGENT_DIRECTORY)
	pnpm install
	git config core.hooksPath .githooks
	@scripts/ensure-env.sh
	@scripts/ensure-examples.sh

infra-up:
	docker compose $$(scripts/compose-profiles.sh profiles) up -d --wait

infra-down:
	docker compose $$(scripts/compose-profiles.sh profiles) down

# --no-sync keeps the logo instant: the environment syncs later, when a process needs it.
logo:
	@uv run --no-sync python -m ragson_server.startup_banner

# The whole stack in containers: UI on :8080, MCP on :8765. It shares ./data with `make dev`.
up:
	@$(MAKE) --no-print-directory logo
	@scripts/ensure-env.sh
	@scripts/ensure-examples.sh
	@scripts/dev-check.sh stack-ports
	env $$(scripts/compose-profiles.sh addresses) docker compose $$(scripts/compose-profiles.sh profiles) --profile app up -d --build --wait
	@scripts/dev-check.sh stack-ready

# Stops the containers and keeps every volume and ./data.
down:
	docker compose $$(scripts/compose-profiles.sh profiles) --profile app down

logs:
	docker compose --profile app logs -f $(SERVICE)

dev:
	@$(MAKE) --no-print-directory logo
	@scripts/ensure-env.sh
	@scripts/ensure-examples.sh
	@scripts/dev-check.sh ports
	@$(MAKE) --no-print-directory infra-up
	@$(MAKE) --no-print-directory -j4 dev-server dev-web dev-mcp dev-ready

dev-ready:
	@scripts/dev-check.sh ready

dev-mcp:
	RAGSON_STARTUP_BANNER=false RAGSON_WEB_URL=http://localhost:5174 RAGSON_API_URL=http://127.0.0.1:8000 $(AGENT) ragson mcp

dev-server:
	STARTUP_BANNER=false uv run uvicorn ragson_server.main:app --reload --reload-dir apps/server/src --reload-dir packages/sdk/src

admin-reset-password:
	uv run python -m ragson_server.admin_cli reset-password

dev-web:
	$(WEB) dev

build-web:
	$(WEB) build

test:
	uv run pytest
	$(AGENT_TOOLS) pytest

test-sdk:
	uv run pytest packages/sdk/tests

test-server:
	uv run pytest apps/server/tests

test-agent:
	$(AGENT_TOOLS) pytest

# LITELLM_MODE=PRODUCTION stops litellm from loading the root .env, so no real store is reached.
bench-experiments:
	LITELLM_MODE=PRODUCTION BOOTSTRAP_ON_STARTUP=false CHROMA_HOST=127.0.0.1 CHROMA_PORT=1 \
	EMBEDDING_CONNECTION_ID=env:none PYTHONPATH=$(PYTHONPATH):apps/server \
	uv run python -m benchmarks.experiments $(ARGS)

lint:
	uv run ruff check packages apps/server $(AGENT_DIRECTORY)
	uv run ruff format --check packages apps/server $(AGENT_DIRECTORY)
	uv run pyright
	uv run lint-imports
	$(AGENT_TOOLS) pyright
	$(AGENT_TOOLS) lint-imports

format:
	uv run ruff check --fix packages apps/server $(AGENT_DIRECTORY)
	uv run ruff format packages apps/server $(AGENT_DIRECTORY)

check-api-contract:
	$(WEB) generate:api
	git diff --exit-code -- apps/console/src/shared/api/schema.gen.ts || (echo "API contract changed: run 'pnpm --filter console generate:api' and commit the regenerated wire types"; exit 1)
	$(WEB) exec tsc --noEmit

# Calls the paid decision model once per golden case, so it stays out of `make check`.
check-judge:
	uv run python -m ragson_server.judge_check $(ARGS)

refresh-model-benchmarks:
	uv run python apps/server/scripts/refresh_model_benchmarks.py

build-benchmarks:
	uv run python apps/server/scripts/build_benchmark_bundles.py $(ARGS)

check: lint test build-web
