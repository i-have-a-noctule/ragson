#!/usr/bin/env bash
set -uo pipefail

API_PORT=8000
WEB_PORT=5174
MCP_PORT=8765
STACK_WEB_PORT=8080
READY_TIMEOUT_SECONDS=120
STACK_READY_TIMEOUT_SECONDS=300
SETUP_COMMAND='uv run --project apps/cli ragson setup'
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
	printf '\n  Another `make dev` is probably still running. Stop it with Ctrl+C in its terminal, or run:\n\n    kill %s\n\n' "${busy_pids% }"
	exit 1
}

answers() {
	curl -sf -o /dev/null -m 5 "$1"
}

check_stack_ports() {
	local busy='' port
	for port in "$API_PORT" "$WEB_PORT"; do
		[ -n "$(listening_pids "$port")" ] && busy+=" $port"
	done
	if [ -n "$busy" ]; then
		printf '%s✗ A `make dev` is running (port%s in use).%s\n' "$RED" "$busy" "$RESET"
		printf '  Both use ./data and SQLite accepts one writer. Stop it with Ctrl+C first.\n\n'
		exit 1
	fi
	for port in "$STACK_WEB_PORT" "$MCP_PORT"; do
		[ -n "$(listening_pids "$port")" ] && busy+=" $port"
	done
	if [ -n "$busy" ]; then
		printf '%s✗ Port%s already in use. Is the stack already up? Run `make down` first.%s\n\n' "$RED" "$busy" "$RESET"
		exit 1
	fi
}

# The container writes the token file as root, so on Linux only the container can read it.
read_setup_token() {
	if [ "$1" = "http://localhost:$STACK_WEB_PORT" ]; then
		docker compose --profile app exec -T server cat "$SETUP_TOKEN_FILE" </dev/null 2>/dev/null
	else
		cat "$SETUP_TOKEN_FILE" 2>/dev/null
	fi
}

print_setup_step() {
	local web_url=$1 setup_token setup_command=$SETUP_COMMAND
	setup_token=$(read_setup_token "$web_url")
	if [ -n "$setup_token" ]; then
		printf '\n  %sNo admin yet. Open this link to create it:%s\n\n    %s/setup#token=%s\n' "$YELLOW$BOLD" "$RESET" "$web_url" "$setup_token"
		return
	fi
	[ "$web_url" != "http://localhost:$STACK_WEB_PORT" ] && setup_command+=" --web-url $web_url"
	printf '\n  %sNo admin yet. Run: %s%s\n' "$YELLOW$BOLD" "$setup_command" "$RESET"
}

print_agent_lines() {
	local web_url=$1
	printf '  MCP       claude mcp add --transport http ragson http://localhost:%s/mcp\n' "$MCP_PORT"
	if [[ $(curl -sf -m 5 "$web_url/api/auth/session") == *'"setup_required":true'* ]]; then
		print_setup_step "$web_url"
	fi
	printf '\n'
}

wait_until_stack_ready() {
	local web_url="http://localhost:$STACK_WEB_PORT" deadline=$((SECONDS + STACK_READY_TIMEOUT_SECONDS)) health
	until health=$(curl -sf -m 5 "$web_url/api/health"); do
		if [ "$SECONDS" -ge "$deadline" ]; then
			printf '\n%s✗ Stack not ready after %ss. See: make logs%s\n\n' "$RED$BOLD" "$STACK_READY_TIMEOUT_SECONDS" "$RESET"
			exit 1
		fi
		sleep 2
	done
	if [[ $health == *'"status":"ok"'* ]]; then
		printf '\n%s✔ Ragson is up%s\n' "$GREEN$BOLD" "$RESET"
	else
		printf '\n%s⚠ Up, but some infrastructure is unreachable: %s%s\n' "$YELLOW$BOLD" "$health" "$RESET"
	fi
	printf '  UI        %s\n' "$web_url"
	print_agent_lines "$web_url"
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
stack-ports) check_stack_ports ;;
stack-ready) wait_until_stack_ready ;;
*)
	echo "usage: $0 ports|ready|stack-ports|stack-ready" >&2
	exit 2
	;;
esac
