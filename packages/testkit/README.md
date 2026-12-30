# ragson-testkit

The pytest plugin of the Ragson tests. The rules are in [`TESTS.md`](../../TESTS.md). The package never imports `ragson_server` or `ragson_sdk`, so `apps/cli`, which has its own lock, can use it too.

| Fixture | What it gives |
|---|---|
| `stack` | The address of each container that `make test-up` starts |
| `lane` | A private WireMock path that stands in for a paid provider |
| `unique_name` | A name that no other test uses |
| `postgres_database_url` | An empty Postgres database for one test |
| `running_server` | One real Ragson server for each test worker |
| `start_server` | A private server for a test that restarts it or changes its stores |
| `relay_to` | A TCP relay that a test can stop, to copy a store that goes down |
| `closed_address` | The address of a service that is down |
| `http_client` | An HTTP client for the adapters that take one |

`store_backends.py` lists the stores of the contract tests. `tier_rules.py` holds the checks behind the guard.
