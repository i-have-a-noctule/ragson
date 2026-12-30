#!/usr/bin/env bash
# The first minutes of a new user, on the real docker-compose.yml: `docker compose up` prints the
# setup link, the link creates the admin, and the console reaches the server, the stores and the
# MCP server. CI builds the images and copies .env.example to .env before it.
# It creates an admin in the ragson_data volume, so run it only where Ragson has no data.
set -euo pipefail

LINK_TIMEOUT_SECONDS=300
READY_TIMEOUT_SECONDS=60

work=$(mktemp -d)
output="$work/output.txt"
cookies="$work/cookies.txt"
: >"$output"

finish() {
	status=$?
	if [ "$status" -ne 0 ]; then
		{
			cat "$output"
			docker compose ps --all
			docker compose logs --no-color --tail 100 server web mcp
		} 2>&1 | sed 's/token=.*/token=***/'
	fi
	docker compose stop
	rm -rf "$work"
	exit "$status"
}
trap finish EXIT

fail() {
	printf '✗ %s\n' "$1"
	exit 1
}

wait_for() {
	local seconds=$1 deadline
	shift
	deadline=$((SECONDS + seconds))
	until "$@"; do
		[ "$SECONDS" -lt "$deadline" ] || return 1
		sleep 1
	done
}

link_is_printed() {
	grep -q '/setup#token=' "$output"
}

console_opens() {
	curl -sf -m 5 "$console/setup" | grep -q '<div id="app">'
}

api() {
	curl -sS --fail-with-body -m 30 --cookie "$cookies" --cookie-jar "$cookies" -H "Origin: $console" "$console/api$1" "${@:2}"
}

mcp_runs() {
	[ "$(api /mcp/status | jq -r .server_state)" = running ]
}

docker compose up >"$output" 2>&1 &
wait_for "$LINK_TIMEOUT_SECONDS" link_is_printed || fail 'docker compose up printed no setup link.'
link=$(grep -o 'http://[^ ]*/setup#token=[^ ]*' "$output" | head -n 1)
console=${link%%/setup#*}
printf '✓ The setup link points to %s\n' "$console"

wait_for "$READY_TIMEOUT_SECONDS" console_opens || fail 'The console did not open at the address of the link.'
printf '✓ The console opens\n'

jq -n --arg token "${link#*#token=}" --arg password "$(openssl rand -hex 16)" \
	'{setup_token: $token, username: "install-test", password: $password}' |
	api /auth/setup -H 'Content-Type: application/json' --data @- >/dev/null
[ "$(api /auth/session | jq -r .signed_in)" = true ] || fail 'The new admin is not signed in.'
printf '✓ The link creates the admin and signs in\n'

for connection in env:qdrant env:memgraph env:postgres; do
	api "/infrastructure/connections/$connection/test" --request POST >"$work/connection.json"
	[ "$(jq -r .state "$work/connection.json")" = ok ] ||
		fail "$connection does not answer: $(jq -c . "$work/connection.json")"
done
printf '✓ The three default stores answer\n'

wait_for "$READY_TIMEOUT_SECONDS" mcp_runs || fail "The MCP server does not run: $(api /mcp/status | jq -r .server_state)"
printf '✓ The MCP server answers\n'
