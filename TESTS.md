# Tests

A test of Ragson earns its place: it names the defect that it catches, and it fails when that defect comes back. It stays green when the code only changes its shape. The number of tests is never a goal, and the project has no coverage floor.

## The tiers

| Tier | Folder | Uses | Runs |
|---|---|---|---|
| Unit | `<package>/tests/unit/` | Pure functions. No container and no network | `make test-unit`, in `make check` |
| Integration | `<package>/tests/integration/` | The real stores, WireMock lanes and the real server process | `make test-integration`, on each pull request |
| Browser | `e2e/tests/` | The images that users install, on the test stores and WireMock, in Chromium | `make test-e2e`, on a promotion to `qa` or `main` |
| Nightly | The same integration files, with the mark `nightly` | One optional store at a time | `make test-stores STORE=chroma`, each night and on a promotion to `main` |

`make test` runs the first two tiers. `make test-up` starts the containers of this checkout and `make test-down` removes them with their data. Docker picks the ports, so the tests run beside `make dev` and beside another worktree.

## The rules

The guard (`packages/testkit/tests/unit/test_tier_rules.py`), the pytest plugin and `ruff` check some rules. The others need a review.

### A reason to exist

1. **The docstring of each test file has a `Catches:` list.** Each line names a defect that a user or a caller could meet. *(Guard)*
2. **A unit test opens no network connection.** A test that needs a container goes to `tests/integration/`. *(Plugin and guard)*
3. **Test a public interface**: an HTTP route, an MCP tool, a port of the SDK, a page or a pure function that decides something. Never a private name.
4. **Assert what a caller sees**: the answer, the stored record, the error, the request that reached the provider. Never a private attribute, the order of the calls or the text of a query.
5. **Ask if a correct refactor can fail the test.** If it can, the assertion is wrong.
6. **Name the defect before you write the test.** Without a defect, write no test. Do not test a constant, a type or a library.

### Real dependencies

7. **Use no mock and no fake.** Use a container of the stack or a WireMock lane. *(`ruff`)*
8. **Force a failure from outside.** A lane scenario makes a provider fail. `relay_to` makes a store go down.
9. **One contract suite runs on each implementation of a port.** A new store joins `store_backends.py` and gets no test file of its own.
10. **Each test makes its own names** with `unique_name`. Never assert on everything that a store holds, because other tests use it at the same time.

### The shape of a test

11. **A test body has no `if`, `for`, `while` or `try`.** Use parameters, a fixture or a named helper. *(Guard)*
12. **Expected values are literals.** Never compute them with the code under test.
13. **Never wait for a fixed time.** Wait for a condition, with a deadline. *(Guard)*
14. **Never skip a test and never mark it as flaky.** Fix it or delete it. *(`ruff`)*
15. **The name of a test is a sentence about the behavior**: `test_a_filter_applies_before_the_cut_to_top_k`, never `test_query_2`.

### Proof

16. **See each new test fail.** Write it before the fix, or break the code for a moment.
17. **Use Hypothesis for a promise that holds for every input**, only on pure functions of the unit tier. *(Guard)*
18. **When Hypothesis finds a failure, keep the small input that it prints** as an example test.
19. **For a bug, commit the failing test and the fix together.** Name the test after the behavior, not after the ticket.

## Write a test

1. Write the defect in one sentence. It becomes a line of the `Catches:` list.
2. Find the interface where a caller meets the defect, and choose the tier.
3. Look for a file that already owns this interface. Add the test there.
4. Write the test and see it fail for that reason.
5. Make it pass. Then run the file three times with `-n 4`, because the order must not matter.

```python
"""The promises of VectorStore, on every store.

Catches:
- a filter that runs after the cut to top_k, so a search returns too few passages
"""


async def test_a_filter_applies_before_the_cut_to_top_k(store, collection): ...
```

## The provider lanes

A lane is a private path of the WireMock container: `/lanes/<lane id>/<scenario>/v1/...`. Give its address to the client as the base URL of the provider.

| Call | Use |
|---|---|
| `lane.base_url()` | A healthy provider. The model `careful` answers from the passages, and `careless` gives a wrong answer |
| `lane.base_url("unauthorized")` | Each request gets a 401 that repeats the key, so a test can prove that the message hides it |
| `lane.fail_once("embeddings", status=429)` | The next request fails and the ones after it work |
| `lane.answer_next("embeddings", {...})` | The next request gets this answer. Several calls queue up in their order. `delay_seconds` makes it slow |
| `lane.drop_next("batches")` | The provider receives the next request and closes the connection |
| `lane.requests_to("batches")` | The requests that arrived, the oldest first |
| `await lane.wait_for_requests("batches", 2)` | Waits until the second request arrived |
| `lane.pace("embeddings", median_milliseconds=60, sigma=0.3)` | Each healthy answer waits a random time, as a real provider does. The benchmark uses it |
| `lane.call_times()` | When each answered request started and ended |

The scenarios are `ok`, `unauthorized`, `rate-limited`, `server-error`, `connection-reset`, `slow`, `malformed` and `empty`. The vector of a text is its topic (`refund` or `shipping`), so a test knows which passage a search must return. The answers are in `testing/wiremock/mappings/`. Do not add a WireMock scenario with a fixed name to these files: its state belongs to the whole container.

## The test server

`running_server` serves the ordinary flows of one worker. A test that restarts the server or changes its stores takes a private one from `start_server({...})`. Both read no `.env`.

- Keep the bootstrap off on a server that uses a shared store. The bootstrap deletes each collection whose knowledge base is not on its own disk.
- Send `scoring.hallucination_check=false` with an experiment. The check downloads a local model.

## The stores with no contract run

Pinecone and S3 Vectors exist only in the cloud, so no test runs on them.

## Review a test

1. Does the `Catches:` list name a defect that matters, and does the test fail when you put it in the code?
2. Does the test stay green when the code changes its shape and keeps its behavior?
3. Does another test already fail for the same defect? Then one of them goes.
