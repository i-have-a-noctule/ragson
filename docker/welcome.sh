#!/bin/sh
# The only output of `docker compose up`: where Ragson runs, and the setup link of a new install.
set -eu

SETUP_TOKEN_FILE=data/auth/setup-token

python -m ragson_server.startup_banner
printf '  Console   http://localhost:8080\n'
printf '  MCP       http://localhost:8765/mcp\n\n'
if [ -s "$SETUP_TOKEN_FILE" ]; then
	printf '  Open this link to create the admin:\n\n'
	printf '  http://localhost:8080/setup#token=%s\n\n' "$(cat "$SETUP_TOKEN_FILE")"
fi

# `docker compose up --wait` fails when a service ends, so this one stays.
exec sleep infinity
