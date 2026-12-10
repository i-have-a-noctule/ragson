#!/usr/bin/env bash
set -euo pipefail

ENV_FILE=.env
EXAMPLE_FILE=.env.example
INBOX_DIRECTORY=data/inbox
TOKEN_VARIABLE=ADMIN_API_TOKEN

if [ ! -f "$ENV_FILE" ]; then
	cp "$EXAMPLE_FILE" "$ENV_FILE"
	printf 'Created %s from %s: add the key of your model provider to it.\n' "$ENV_FILE" "$EXAMPLE_FILE"
fi

mkdir -p "$INBOX_DIRECTORY"

token_line=$(grep -E "^${TOKEN_VARIABLE}=" "$ENV_FILE" | tail -n 1 || true)
token_value=${token_line#*=}
token_value=${token_value//[\"\' ]/}
[ -n "$token_value" ] && exit 0

new_token=$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')
if [ -n "$token_line" ]; then
	rewritten=$(mktemp)
	awk -v variable="$TOKEN_VARIABLE" -v token="$new_token" '
		!written && index($0, variable "=") == 1 { print variable "=" token; written = 1; next }
		{ print }
	' "$ENV_FILE" >"$rewritten"
	# cat keeps the permissions of the existing .env; mv would take those of the temp file.
	cat "$rewritten" >"$ENV_FILE"
	rm -f "$rewritten"
else
	printf '\n%s=%s\n' "$TOKEN_VARIABLE" "$new_token" >>"$ENV_FILE"
fi
printf 'Wrote a new %s to %s.\n' "$TOKEN_VARIABLE" "$ENV_FILE"
