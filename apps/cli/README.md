# cli

The `ragson` command: the terminal and MCP interface of Ragson. It talks to the Ragson server only through its HTTP API, so Ragson must be running (`docker compose up`).

| Command | What it does |
| --- | --- |
| `ragson setup` | Creates the first admin. It reads the setup token of `make dev` from `data/auth/setup-token`, or asks for it |
| `ragson mcp` | Starts the MCP server on port 8765, so a coding agent can create knowledge bases, run experiments and read the verdict |
| `ragson mcp-command` | Prints the command that adds the MCP server to Claude Code |
| `ragson providers ...` | Adds model provider connections. It asks for secrets with a hidden prompt |
| `ragson infrastructure ...` | Adds store and database connections that need a secret |

Each stable release is on PyPI as `ragson-cli`, so it runs without a clone:

```bash
uvx --from ragson-cli ragson mcp
```

In this repository, run it from the root:

```bash
uv run --project apps/cli ragson --help
```

## Layout

| Path | Holds |
| --- | --- |
| `src/ragson_cli/cli/` | The Typer commands |
| `src/ragson_cli/mcp/` | The MCP server: its tools, schemas, guidance and the `/status` route that the console reads |
| `src/ragson_cli/api_client.py` | The HTTP client that both use |
| `src/ragson_cli/settings.py` | The settings (`RAGSON_*` variables and `ADMIN_API_TOKEN` from `.env`) |

## Why it has its own lock

`fastmcp` needs `python-dotenv>=1.1`, and `ragson-sdk[all]` pins `1.0.1`. So this package is not a member of the uv workspace and keeps its own `uv.lock`. The `.importlinter` of this folder makes sure that it never imports `ragson_server` or `ragson_sdk`.

## Development

```bash
make test-agent    # the tests of this package
make dev-mcp       # the MCP server against make dev
```
