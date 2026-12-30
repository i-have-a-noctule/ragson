# Browser tests

The tests drive the app that users install in Chromium: the three images of `docker-compose.yml`, on the test stores, with WireMock as the only provider. They read no `.env`.

```bash
make test-e2e                                # builds, starts, runs and removes the stack
scripts/e2e.sh tests/sign-in.spec.ts         # one file, after the first run that creates the admin
E2E_KEEP=1 scripts/e2e.sh                    # leaves the stack up at http://localhost:18080
E2E_WEB_PORT=18081 make test-e2e             # another port, when 18080 is busy
```

Install the browser once with `pnpm --filter e2e exec playwright install chromium`.

A failed test leaves a trace and `containers.log` in `e2e/test-results/`. Open a trace with:

```bash
pnpm --filter e2e exec playwright show-trace test-results/<test>/trace.zip
```

The rules of `TESTS.md` apply. Find elements by role, label or text, never by a CSS class. Each flow ends with `expectNoSeriousViolation`, and no accessibility rule is turned off.
