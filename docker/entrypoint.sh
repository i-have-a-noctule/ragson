#!/bin/sh
set -eu

TOKEN_FILE=/run/ragson/admin-api-token

# .env is a copy of .env.example, where an empty value means that nothing is set. Compose passes it
# as an empty variable, and some libraries read that as a real value (HF_HOME, AWS_PROFILE).
for variable in $(env | sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=$/\1/p'); do
	unset "$variable"
done

# The server and the MCP server share one internal token. The server starts first and creates it,
# so a new user sets nothing; ADMIN_API_TOKEN in .env replaces it.
if [ -z "${ADMIN_API_TOKEN:-}" ]; then
	if [ ! -s "$TOKEN_FILE" ]; then
		(umask 077 && python -c 'import secrets; print(secrets.token_urlsafe(32))' >"$TOKEN_FILE")
	fi
	ADMIN_API_TOKEN=$(cat "$TOKEN_FILE")
	export ADMIN_API_TOKEN
fi

exec "$@"
