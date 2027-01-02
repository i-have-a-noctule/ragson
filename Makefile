export PYTHONPATH := packages/sdk/src:apps/server/src:packages/testkit/src

WEB := pnpm --filter console
# ragson-cli has its own lock and venv; PYTHONPATH is cleared so it never sees ragson_server.
AGENT_DIRECTORY := apps/cli
AGENT := PYTHONPATH= uv run --project $(AGENT_DIRECTORY)
AGENT_TOOLS := cd $(AGENT_DIRECTORY) && PYTHONPATH= uv run

.PHONY: install logo infra-up infra-down dev dev-server dev-web dev-mcp dev-ready build-web admin-reset-password test test-unit test-up test-down test-integration test-integration-server test-integration-agent test-durations test-stores test-e2e bench-experiments lint format check-api-contract check-judge refresh-model-benchmarks build-benchmarks check-layout check

install:
	uv sync
	uv sync --project $(AGENT_DIRECTORY)
	pnpm install
	git config core.hooksPath .githooks
	@scripts/ensure-env.sh
	@scripts/ensure-examples.sh

# Only the stores, for work on the code: `docker compose up` starts the whole app.
infra-up:
	docker compose up -d --wait $$(scripts/dev-stores.sh services)

infra-down:
	docker compose --profile '*' down

# --no-sync keeps the logo instant: the environment syncs later, when a process needs it.
logo:
	@uv run --no-sync python -m ragson_server.startup_banner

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

# LITELLM_MODE=PRODUCTION stops litellm from loading the empty values of .env as real ones.
dev-server:
	env $$(scripts/dev-stores.sh environment) LITELLM_MODE=PRODUCTION STARTUP_BANNER=false uv run uvicorn ragson_server.main:app --reload --reload-dir apps/server/src --reload-dir packages/sdk/src

admin-reset-password:
	uv run python -m ragson_server.admin_cli reset-password

dev-web:
	$(WEB) dev

build-web:
	$(WEB) build

# Fast: no container and no socket.
test-unit:
	uv run pytest -m "not integration"
	$(AGENT_TOOLS) pytest -m "not integration"
	$(WEB) test

test-up:
	scripts/test-stack.sh up

test-down:
	scripts/test-stack.sh down

test-integration: test-integration-server test-integration-agent

# SHARD=2/4 runs the second of four parts of equal time, by the times of .test_durations.
SERVER_TESTS := uv run pytest -m "integration and not nightly" -n 4 --dist worksteal --durations 10
SHARD_PARTS = $(subst /, ,$(SHARD))
test-integration-server: test-up
	$(SERVER_TESTS) $(if $(SHARD),--group $(word 1,$(SHARD_PARTS)) --splits $(word 2,$(SHARD_PARTS)) --splitting-algorithm least_duration)

# Run it when the parts in CI no longer take the same time.
test-durations: test-up
	$(SERVER_TESTS) --store-durations --clean-durations

test-integration-agent: test-up
	$(AGENT_TOOLS) pytest -m integration -n 4 --dist worksteal

# One optional store: make test-stores STORE=chroma
test-stores:
	scripts/test-stack.sh up $(STORE)
	uv run pytest -m nightly -k $(STORE) -n 4

# The browser tests, on the images that users install: see e2e/README.md.
test-e2e:
	scripts/e2e.sh

test: test-unit test-integration

# Prints one JSON line. For example: make bench-experiments ARGS="--cases 24 --contenders simple"
bench-experiments: test-up
	uv run python apps/server/benchmarks/experiments.py $(ARGS)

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

check-layout:
	$(WEB) check:layout

check: lint test-unit check-layout build-web
