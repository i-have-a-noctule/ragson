# Contributing to Ragson

Thank you for your help. Ragson has one goal: to make it easy to compare RAG pipeline configurations on the same testset. A change is good when it makes that comparison easier, clearer or cheaper.

## Before you start

- For a bug, open an issue with the steps to reproduce it.
- For a new feature or a large change, open an issue first, so we can agree on the approach before you write code.
- For a security problem, do not open an issue. Follow [`SECURITY.md`](SECURITY.md).

## Set up

You need [uv](https://docs.astral.sh/uv/), Node 22 with [pnpm](https://pnpm.io), Docker and `make`.

```bash
git clone https://github.com/i-have-a-noctule/ragson.git
cd ragson
make install    # Python and JavaScript dependencies, the git hooks, .env and the demo data
make dev        # the stores in Docker, then the server, the console and the MCP server
```

The console opens at http://localhost:5174. Run every command from the repository root.

## Where things are

| Path | What it is |
| --- | --- |
| `packages/sdk` | `ragson-sdk`: the RAG primitives (retrievers, rerankers, chunkers, stores, strategies, evaluation) |
| `apps/server` | `ragson-server`: the FastAPI server, which runs experiments and stores the data |
| `apps/console` | The web console (Vite, React, TanStack) |
| `apps/cli` | The `ragson` CLI and the MCP server |
| `apps/site` | The landing page and the documentation (Astro, Starlight) |
| `examples/` | The demo knowledge base and testset |
| `docker/`, `docker-compose.yml` | The local stack that `make up` starts |

## The rules

The rules of the project are in these files. A pull request must follow them:

- [`AGENTS.md`](AGENTS.md): the architecture, the layers, the contracts of each SDK family and the conventions.
- [`DESIGN.md`](DESIGN.md) and [`ICONS.md`](ICONS.md): the design system of the console and the site.
- [`apps/console/project-architecture.md`](apps/console/project-architecture.md): the rules for every change in the console.

`AGENTS.md` and `CLAUDE.md` are also the instructions for coding agents, so an agent that works on this repo follows the same rules.

## Check your change

```bash
make check                      # lint, type checks, import contracts, tests and the console build
pnpm --filter console test      # the console tests
pnpm --filter console check     # Biome
```

CI runs the same checks on every pull request. A new behavior needs a test next to it.

## Pull requests

1. Create a branch from `develop`.
2. Open the pull request into `develop`. Only `develop` merges into `main`.
3. Write the title in [Conventional Commits](https://www.conventionalcommits.org) form, for example `feat(experiments): show the cost of each stage`. The release notes are made from these titles.
4. Keep one change per pull request.

## License

Ragson is licensed under the [GNU AGPL v3.0](LICENSE). By contributing, you agree that your contribution is licensed under the same terms.
