#!/usr/bin/env bash
# The browser tests, on the app that users install and the test stores. Extra arguments go to
# Playwright, such as `scripts/e2e.sh tests/sign-in.spec.ts`.
#   E2E_WEB_PORT=18081   another port, when 18080 is busy
#   E2E_KEEP=1           leaves the stack up after the run, to look at a failure
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd -P)
digest=$(printf '%s' "$root" | git hash-object --stdin | cut -c 1-8)
port=${E2E_WEB_PORT:-18080}
# An empty environment and an empty .env: the keys and the stores of a developer never reach the
# containers.
compose=(env -i PATH="$PATH" HOME="$HOME" ${DOCKER_HOST+DOCKER_HOST="$DOCKER_HOST"} E2E_WEB_PORT="$port"
	docker compose --env-file /dev/null --project-name "ragson-e2e-$digest"
	--file "$root/testing/docker-compose.yml" --file "$root/testing/docker-compose.e2e.yml")

remove_stack() {
	"${compose[@]}" down --volumes --remove-orphans
}

finish() {
	status=$?
	if [ "$status" -ne 0 ]; then
		mkdir -p "$root/e2e/test-results"
		"${compose[@]}" logs --no-color server mcp >"$root/e2e/test-results/containers.log" 2>&1 || true
	fi
	[ -n "${E2E_KEEP:-}" ] || remove_stack
	exit "$status"
}

pnpm --dir "$root/e2e" run check
# Each run starts at the setup screen, also after a run that a user stopped.
remove_stack
trap finish EXIT
"${compose[@]}" up --detach --build --wait

export E2E_WEB_URL="http://localhost:$port"
E2E_MCP_URL="http://$("${compose[@]}" port mcp 8765)/mcp"
E2E_SETUP_TOKEN=$("${compose[@]}" exec -T server cat /app/data/auth/setup-token)
export E2E_MCP_URL E2E_SETUP_TOKEN
pnpm --dir "$root/e2e" exec playwright test "$@"
