#!/usr/bin/env bash
# The containers of the integration tests, one stack for each checkout.
#   up [service...]         starts the default stores, and the optional ones that it names
#                           (`nightly` names every optional store)
#   down                    removes the stack and its data
#   port <service> <port>   prints the address of a service on this machine
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd -P)
digest=$(printf '%s' "$root" | git hash-object --stdin | cut -c 1-8)
compose=(docker compose --project-name "ragson-test-$digest" --file "$root/testing/docker-compose.yml")

command=${1:-}
[ $# -gt 0 ] && shift

case "$command" in
up)
	profiles=()
	for profile in "$@"; do profiles+=(--profile "$profile"); done
	"${compose[@]}" ${profiles[@]+"${profiles[@]}"} up --detach --wait --quiet-pull
	;;
down)
	"${compose[@]}" --profile '*' down --volumes --remove-orphans
	;;
port)
	"${compose[@]}" --profile '*' port "$1" "$2"
	;;
*)
	echo "usage: $0 up [service...] | down | port <service> <port>" >&2
	exit 2
	;;
esac
