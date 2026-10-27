export PYTHONPATH := packages/rag-sdk/src:apps/server/src

WEB := pnpm --filter web-frontend-ui

.PHONY: install infra-up infra-down dev dev-server dev-web dev-ready build-web test test-sdk test-server lint format check-prompt check-api-contract refresh-model-benchmarks check

install:
	uv sync
	pnpm install
	git config core.hooksPath .githooks

infra-up:
	docker compose up -d --wait

infra-down:
	docker compose down

# Checks the app ports, starts the Docker stack, then backend and frontend in one terminal, their logs
# interleaved, and reports when both answer; Ctrl+C stops both (the containers keep running).
dev:
	@scripts/dev-check.sh ports
	@$(MAKE) --no-print-directory infra-up
	@$(MAKE) --no-print-directory -j3 dev-server dev-web dev-ready

dev-ready:
	@scripts/dev-check.sh ready

dev-server:
	uv run uvicorn rag_server.main:app --reload --reload-dir apps/server/src --reload-dir packages/rag-sdk/src

dev-web:
	$(WEB) dev

build-web:
	$(WEB) build

test:
	uv run pytest

test-sdk:
	uv run pytest packages/rag-sdk/tests

test-server:
	uv run pytest apps/server/tests

lint:
	uv run ruff check packages apps/server
	uv run ruff format --check packages apps/server
	uv run pyright
	uv run lint-imports

format:
	uv run ruff check --fix packages apps/server
	uv run ruff format packages apps/server

check-prompt:
	$(WEB) check:prompt

check-api-contract:
	$(WEB) generate:api
	git diff --exit-code -- apps/web-frontend-ui/src/shared/api/schema.gen.ts || (echo "API contract changed: run 'pnpm --filter web-frontend-ui generate:api' and commit the regenerated wire types"; exit 1)
	$(WEB) exec tsc --noEmit

refresh-model-benchmarks:
	uv run python apps/server/scripts/refresh_model_benchmarks.py

check: lint test build-web
