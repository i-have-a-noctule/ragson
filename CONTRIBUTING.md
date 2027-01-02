# Contributing to Ragson

Thank you for your help. Ragson has one goal: to make it easy to compare RAG pipeline configurations on the same testset. A change is good when it makes that comparison easier, clearer or cheaper.

## Before you start

- For a question or an early idea, use [Discussions](https://github.com/i-have-a-noctule/ragson/discussions).
- For a bug, open an issue with the steps to reproduce it.
- For a new feature or a large change, open an issue first, so we can agree on the approach before you write code.
- For a security problem, do not open an issue. Follow [`SECURITY.md`](SECURITY.md).

## Set up

To use Ragson, follow the [quick start](README.md#quick-start): the app runs in Docker with `docker compose up`. This section is only for work on the code. `make dev` runs the server and the console from your working copy, with reload, and only the stores in Docker.

You need Python 3.12+, [uv](https://docs.astral.sh/uv/) 0.13.7+, Node 22.12+ (22.23.4+ for the site) with [pnpm](https://pnpm.io) 10, Docker and `make`.

```bash
git clone https://github.com/i-have-a-noctule/ragson.git
cd ragson
make install    # Python and JavaScript dependencies, the git hooks, .env and the demo data
make dev        # the stores in Docker, then the server, the console and the MCP server
```

The console opens at http://localhost:5174 and the API at http://localhost:8000. The terminal prints a setup link for the first admin. Run every command from the repository root.

`make dev` keeps its files in `./data`, and the app in Docker keeps them in the `ragson_data` volume. Both use the same stores and ports, so run `docker compose down` before `make dev`. Check your change in the real app with `docker compose up --build` before you open the pull request.

If you forget the admin password while `make dev` runs, use `PYTHONPATH=packages/sdk/src:apps/server/src uv run python -m ragson_server.admin_cli reset-password`.

## Where things are

| Path | What it is |
| --- | --- |
| `packages/sdk` | `ragson-sdk`: the RAG primitives (retrievers, rerankers, chunkers, stores, strategies, evaluation) |
| `packages/testkit` | The pytest plugin of the tests |
| `apps/server` | `ragson-server`: the FastAPI server, which runs experiments and stores the data |
| `apps/console` | The web console (Vite, React, TanStack) |
| `apps/cli` | The `ragson` CLI and the MCP server |
| `apps/site` | The landing page and the documentation (Astro, Starlight) |
| `examples/` | The demo knowledge base and testset |
| `docker/`, `docker-compose.yml` | The app that `docker compose up` starts |

## The rules

The rules of the project are in these files. A pull request must follow them:

- [`AGENTS.md`](AGENTS.md): the architecture, the layers, the contracts of each SDK family and the conventions.
- [`TESTS.md`](TESTS.md): the rules of every test.
- [`DESIGN.md`](DESIGN.md) and [`ICONS.md`](ICONS.md): the design system of the console and the site.
- [`apps/console/project-architecture.md`](apps/console/project-architecture.md): the rules for every change in the console.

`AGENTS.md` and `CLAUDE.md` are also the instructions for coding agents, so an agent that works on this repo follows the same rules.

## Check your change

| Command | Time | Run it |
|---|---|---|
| `make check` | 2 minutes | Before each commit: the lint, the types, the import contracts, the unit tests and the console build |
| `pnpm --filter console check` | Seconds | After a change in the console: Biome |
| `make test-integration` | 5 minutes | Before a pull request: the tests on real stores, in Docker |
| `make test-e2e` | 2 minutes, and more for the first build of the images | After a change to a flow of the console: the browser tests |
| `make test-stores STORE=chroma` | 1 minute | After a change to one optional store: `chroma`, `weaviate`, `milvus`, `elasticsearch`, `opensearch`, `neo4j` or `falkordb` |
| `make bench-experiments` | 20 seconds | Before and after a change to the speed of experiments, on the same machine. Two equal runs can differ by 25%, so repeat it or use more cases (`ARGS="--cases 48"`) |
| `make format` | Seconds | To fix the lint and the format of the Python code |
| `make test-down` | Seconds | To remove the test containers and their data |

A new setting also goes into its group in `.env.example`, with an empty value and its default in the comment; a test fails without it. CI runs the first three on every pull request, adds the browser tests and a full install with `docker compose up` on a promotion to `qa` or `main`, and tests every optional store each night and on a promotion to `main`. A new behavior needs a test, and [`TESTS.md`](TESTS.md) says how to write one.

## Pull requests

1. Create a branch from `develop`.
2. Open the pull request into `develop`. It is the only branch that takes a pull request from any branch; see [Branches and releases](#branches-and-releases).
3. Write the title in [Conventional Commits](https://www.conventionalcommits.org) form, for example `feat(experiments): show the cost of each stage`. CI checks it. Write each commit message in the same form, because the changelog is made from the commits.
   GitHub deletes the branch after the merge.
4. Keep one change per pull request.

## Branches and releases

The repository has three fixed branches. `qa` and `main` only take a pull request from the branch before them, and both merges are merge commits:

| Branch | Takes pull requests from | Holds |
| --- | --- | --- |
| `develop` | Any branch | Every change, once its checks pass |
| `qa` | `develop` | The release candidates: `vX.Y.Z-rc.N` tags and GitHub pre-releases |
| `main` | `qa` | The stable releases: `vX.Y.Z` tags and GitHub releases |

A maintainer promotes a batch from the Actions tab: the Promote workflow, run with `develop-to-qa` or `qa-to-main`, opens the promotion pull request from `develop` into `qa`, or from `qa` into `main`, with the list of its changes. Both it and the release pull requests of `qa` and `main` run with the repository secret `AUTOMATION_PUSH_TOKEN`, a fine-grained PAT with `contents: write` and `pull_requests: write`, and the repository variable `RELEASE_PR_AUTHORS` holds the login of that token; `promote.yml` says why. A problem found on `qa` or `main` is fixed on a new branch and goes through `develop` again, so nothing is committed to `qa` or `main` directly. Each merged promotion is recorded by a tag on its merge commit, `qa-promoted/<run number>` or `main-promoted/<run number>`. After each push to `qa` or `main`, release-please opens the release pull request of that branch; merging it cuts the version tag and the release.

A stable release publishes the images of the app, for amd64 and arm64, with its version and `latest` as tags: `ghcr.io/i-have-a-noctule/ragson-server`, `ragson-web` and `ragson-mcp`. `docker compose up` downloads them. A release candidate gets only its version as a tag, so set `RAGSON_VERSION` in `.env` to try one.

release-please lists every commit in its notes. To give a release short notes, add `.github/release-notes/<version>.md` through `develop`, with `###` headings. The Release workflow puts that text in the changelog and in the GitHub release.

After a stable release, a pull request from `main` into `develop` brings the released version numbers back to `develop`.

## License

Ragson is licensed under the [GNU AGPL v3.0](LICENSE). By contributing, you agree that your contribution is licensed under the same terms.
