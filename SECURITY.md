# Security policy

## Report a vulnerability

Do not open a public issue for a security problem. Report it privately through [GitHub security advisories](https://github.com/i-have-a-noctule/ragson/security/advisories/new). Include the steps to reproduce it, the version or commit, and what an attacker can do with it.

We answer each report and tell you when the fix is released.

## Supported versions

Only the latest release gets security fixes.

## What Ragson is

Ragson is a local, single-user tool. It runs on your machine in Docker, with `docker compose up`, and it is not designed to be exposed to the internet. This defines what we treat as a vulnerability.

In scope:

- A bypass of the admin session or of the setup token.
- A way to read the provider keys or the admin token through the console, the API or the MCP server.
- A port of the local stack that accepts connections from other machines. Every port in `docker-compose.yml` binds to `127.0.0.1`.
- A file upload that writes outside `data/`, or that runs code.
- A secret that is written to a log or to a trace.

Out of scope:

- Problems that need the stack to be exposed to a network, against the documentation.
- Problems in the model providers or the stores themselves. Report those to their vendors.

## New dependency versions wait 7 days

A malicious release is usually found and removed within days. So a new version must be public for 7 days before Ragson can use it. The delay is `exclude-newer` in `pyproject.toml` and in `apps/cli/pyproject.toml` for uv, `minimumReleaseAge` in `pnpm-workspace.yaml` for pnpm, and `cooldown` in `.github/dependabot.yml`.

An urgent security fix can enter earlier through a named exception. Dependabot opens its security pull requests without the delay, but uv and pnpm still refuse the version until the exception is there. In one pull request, add the exception for that package only, then update the lock file. Write the advisory and the date to remove it in the comment.

For uv, in the `[tool.uv]` table of the project that uses the package:

```toml
exclude-newer-package = { some-package = false } # GHSA-xxxx, remove after 2027-01-20
```

Then run `uv lock --upgrade-package some-package`, with `--project apps/cli` for the CLI.

For pnpm, in `pnpm-workspace.yaml`:

```yaml
minimumReleaseAgeExclude:
  - some-package@1.2.3 # GHSA-xxxx, remove after 2027-01-20
```

Then run `pnpm update some-package --recursive`.
