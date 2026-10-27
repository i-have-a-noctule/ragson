#!/usr/bin/env bash
# Console checks for `make dev`: `ports` refuses to start when the app ports are taken,
# `ready` waits for the UI and API to answer, prints whether the setup worked, then reports
# the background knowledge base sync.
set -uo pipefail

API_PORT=8000  # uvicorn's default; RAG_API_URL in apps/web-frontend-ui/.env points here
WEB_PORT=5174  # server.port in apps/web-frontend-ui/vite.config.ts
LANGFUSE_URL=http://localhost:3001  # langfuse-web in docker-compose.yml
READY_TIMEOUT_SECONDS=120
SYNC_POLL_INTERVAL_SECONDS=5

if [ -t 1 ]; then
	GREEN=$'\033[32m' YELLOW=$'\033[33m' RED=$'\033[31m' BOLD=$'\033[1m' RESET=$'\033[0m'
else
	GREEN='' YELLOW='' RED='' BOLD='' RESET=''
fi

check_ports() {
	local busy_pids='' port label pids command
	for entry in "$API_PORT:API" "$WEB_PORT:UI"; do
		port=${entry%%:*}
		label=${entry#*:}
		pids=$(lsof -t -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | sort -u | tr '\n' ' ')
		[ -z "$pids" ] && continue
		command=$(basename "$(ps -o comm= -p "${pids%% *}")")
		printf '%s✗ Port %s (%s) is already in use by %s (pid %s)%s\n' "$RED" "$port" "$label" "$command" "${pids% }" "$RESET"
		busy_pids+=$pids
	done
	[ -z "$busy_pids" ] && return 0
	printf '\n  Another `make dev` is probably still running. Stop it with Ctrl+C in its terminal, or run:\n\n    kill %s\n\n' "${busy_pids% }"
	exit 1
}

answers() {
	curl -sf -o /dev/null -m 5 "$1"
}

wait_until_ready() {
	local deadline=$((SECONDS + READY_TIMEOUT_SECONDS)) health
	until health=$(curl -sf -m 5 "http://localhost:$WEB_PORT/api/health"); do
		if [ "$SECONDS" -ge "$deadline" ]; then
			printf '\n%s✗ Dev environment not ready after %ss%s\n' "$RED$BOLD" "$READY_TIMEOUT_SECONDS" "$RESET"
			answers "http://127.0.0.1:$API_PORT/health" || printf '  API is not answering on :%s, see the uvicorn output above\n' "$API_PORT"
			answers "http://localhost:$WEB_PORT" || printf '  UI is not answering on :%s, see the vite output above\n' "$WEB_PORT"
			printf '\n'
			exit 1
		fi
		sleep 2
	done
	if [[ $health == *'"status":"ok"'* ]]; then
		printf '\n%s✔ Dev environment ready%s\n' "$GREEN$BOLD" "$RESET"
	else
		printf '\n%s⚠ Running, but some infrastructure is unreachable: %s%s\n' "$YELLOW$BOLD" "$health" "$RESET"
	fi
	printf '  UI        http://localhost:%s\n' "$WEB_PORT"
	printf '  API docs  http://127.0.0.1:%s/docs\n' "$API_PORT"
	printf '  Langfuse  %s\n\n' "$LANGFUSE_URL"
	if [[ $health == *'"knowledge_bases":"syncing"'* ]]; then
		wait_until_synced
	fi
}

wait_until_synced() {
	local health
	printf '… Syncing knowledge bases in the background\n'
	while health=$(curl -sf -m 5 "http://localhost:$WEB_PORT/api/health") &&
		[[ $health == *'"knowledge_bases":"syncing"'* ]]; do
		sleep "$SYNC_POLL_INTERVAL_SECONDS"
	done
	case $health in
	*'"knowledge_bases":"ready"'*) printf '%s✔ Knowledge bases synced%s\n\n' "$GREEN$BOLD" "$RESET" ;;
	*'"knowledge_bases":"failed"'*) printf '%s⚠ Knowledge base sync failed, see the server log%s\n\n' "$YELLOW$BOLD" "$RESET" ;;
	*'"knowledge_bases":'*) ;;
	*) printf '%s⚠ API stopped answering before the knowledge base sync finished%s\n\n' "$YELLOW$BOLD" "$RESET" ;;
	esac
}

case ${1:-} in
ports) check_ports ;;
ready) wait_until_ready ;;
*)
	echo "usage: $0 ports|ready" >&2
	exit 2
	;;
esac
