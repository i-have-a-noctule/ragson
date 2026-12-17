#!/bin/sh
# The post_start hook of the server, and the only output of `docker compose up`: where Ragson runs,
# and the setup link of a new install. It always exits 0, because a failed hook fails the server.
set -u

SETUP_TOKEN_FILE=data/auth/setup-token

# The server writes the setup token before /health answers. It never waits for web or mcp: they
# start after this hook ends.
if ! python - <<'EOF'
import time
import urllib.request

deadline = time.monotonic() + 300
while time.monotonic() < deadline:
    try:
        urllib.request.urlopen("http://127.0.0.1:8000/health", timeout=3)
        raise SystemExit(0)
    except OSError:
        time.sleep(1)
raise SystemExit(1)
EOF
then
	printf 'Ragson did not answer. Run docker compose logs server to see why.\n'
	exit 0
fi

python -m ragson_server.startup_banner
printf '  Console   http://localhost:8080\n'
printf '  MCP       http://localhost:8765/mcp\n\n'
if [ -s "$SETUP_TOKEN_FILE" ]; then
	printf '  Open this link to create the admin:\n\n'
	printf '  http://localhost:8080/setup#token=%s\n\n' "$(cat "$SETUP_TOKEN_FILE")"
fi
exit 0
