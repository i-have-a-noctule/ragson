#!/usr/bin/env bash
set -uo pipefail

API_PORT=8000
WEB_PORT=5174
MCP_PORT=8765
READY_TIMEOUT_SECONDS=120
SETUP_TOKEN_FILE=data/auth/setup-token
SYNC_POLL_INTERVAL_SECONDS=5

if [ -t 1 ]; then
	GREEN=$'\033[32m' YELLOW=$'\033[33m' RED=$'\033[31m' BOLD=$'\033[1m' RESET=$'\033[0m'
else
	GREEN='' YELLOW='' RED='' BOLD='' RESET=''
fi

listening_pids() {
	lsof -t -nP -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | sort -u | tr '\n' ' '
}

check_ports() {
	local busy_pids='' port label pids command
	for entry in "$API_PORT:API" "$WEB_PORT:UI" "$MCP_PORT:MCP"; do
		port=${entry%%:*}
		label=${entry#*:}
		pids=$(listening_pids "$port")
		[ -z "$pids" ] && continue
		command=$(basename "$(ps -o comm= -p "${pids%% *}")")
		printf '%s✗ Port %s (%s) is already in use by %s (pid %s)%s\n' "$RED" "$port" "$label" "$command" "${pids% }" "$RESET"
		busy_pids+=$pids
	done
	[ -z "$busy_pids" ] && return 0
	printf '\n  If Ragson runs in Docker, run `docker compose down`. If another `make dev` runs, stop it with Ctrl+C, or run:\n\n    kill %s\n\n' "${busy_pids% }"
	exit 1
}

answers() {
	curl -sf -o /dev/null -m 5 "$1"
}

print_agent_lines() {
	local web_url=$1
	printf '  MCP       claude mcp add --scope user --transport http ragson http://localhost:%s/mcp\n' "$MCP_PORT"
	if [[ $(curl -sf -m 5 "$web_url/api/auth/session") == *'"setup_required":true'* ]]; then
		printf '\n  %sNo admin yet. Open this link to create it:%s\n\n    %s/setup#token=%s\n' "$YELLOW$BOLD" "$RESET" "$web_url" "$(cat "$SETUP_TOKEN_FILE")"
	fi
	printf '\n'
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
	print_agent_lines "http://localhost:$WEB_PORT"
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
