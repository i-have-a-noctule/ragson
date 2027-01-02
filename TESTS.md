# Tests

A test of Ragson earns its place: it names the defect that it catches, and it fails when that defect comes back. It stays green when the code only changes its shape. The number of tests is never a goal, and the project has no coverage floor.

## The tiers

| Tier | Folder | Uses | Runs | Time limit |
|---|---|---|---|---|
| Unit | `<package>/tests/unit/` | Pure functions. No container and no network | `make test-unit`, in `make check` | 1 minute |
| Integration | `<package>/tests/integration/` | The real stores, WireMock lanes and the real server process | `make test-integration`, on each pull request | 5 minutes |
| Browser | `e2e/tests/` | The images that users install, on the test stores and WireMock, in Chromium | `make test-e2e`, on a promotion to `qa` or `main` | 5 minutes, without the build of the images |
| Nightly | The same integration files, with the mark `nightly` | One optional store at a time | `make test-stores STORE=chroma`, each night and on a promotion to `main` | 5 minutes for each store |

`make test` runs the first two tiers. CI deals the integration tests to several machines: `make test-integration-server SHARD=2/4` runs one part of the server tests, `make test-durations` measures them again when the parts drift apart, and `make test-integration-agent` runs the agent tests. `make test-up` starts the containers of this checkout and `make test-down` removes them with their data. Docker picks the ports, so the tests run beside `make dev` and beside another worktree.

## The rules

A word in brackets names the tool that checks a rule: the guard (`packages/testkit/tests/unit/test_tier_rules.py`), the pytest plugin or `ruff`. The guard reads the Python tests. A review checks everything else.

### What to test

1. **Start with the largest risk.** Test in this order, and stop where a defect would cost nobody anything:
   1. A comparison that shows a wrong or a false winner.
   2. Work of the user that is lost.
   3. Money that is paid twice, or paid with no warning.
   4. A secret that shows, or a stranger who gets in.
   5. A failure that does not say its cause.
2. **Name the defect before you write the test.** The docstring of each file has a `Catches:` list, and each line is a defect that a user or a caller could meet. Without a defect, write no test: a constant, a type, a copied list and a library need none. *(Guard)*
3. **Prove that a setting has its effect.** A setting that the user can change has a test that changes only this setting and sees another result. A value that Ragson saves and shows, but never uses, gives a false comparison.
4. **One defect has one test, on the cheapest tier that can meet it.** If another test already fails for the defect, write no second one.

### How to test

5. **Call a public interface and assert what its caller sees.** An interface is an HTTP route, an MCP tool, a port of the SDK, a page or a pure function that decides something. The caller sees the answer, the stored record, the error or the request that reached the provider. The caller never sees a private name, the order of the calls, a query or a log event. A correct refactor keeps the test green.
6. **Use the real dependency, never a mock or a fake.** Use a container of the stack or a WireMock lane, and force a failure from outside: a lane scenario, or `relay_to` to stop a store. One contract suite runs on each implementation of a port, so a new store joins `store_backends.py` and gets no test file of its own. *(`ruff`)*
7. **Each test owns its data.** Make each name with `unique_name`, and never assert on everything that a store holds.
8. **The assertion refuses each plausible wrong answer.** Compare with one exact literal. Never compute it with the code under test, never accept one of several outcomes, and never stop at "it is not empty" when the value is known.
9. **The test reads like a sentence.** Its name says the behavior (`test_a_filter_applies_before_the_cut_to_top_k`, never `test_query_2`). Its body has no `if`, `for`, `while` or `try`; use parameters, a fixture or a named helper. *(Guard)*
10. **Use Hypothesis for a promise that holds for every input**, only on pure functions of the unit tier. The inputs must reach the limit that the promise is about. When Hypothesis finds a failure, keep its small input as an example test. *(Guard)*
11. **A test is fast and certain.** A unit test opens no network connection. Wait for a condition with a deadline, never for a fixed time. Never skip a test and never mark it as flaky: fix it or delete it. Share a server or an index that no test changes, and keep each tier under its time limit in the table above. *(Plugin, guard and `ruff`)*

### Proof

12. **See the test fail for its defect, and write that defect in the commit message.** Put the defect in the code, see red, take it out, see green. One line is enough: `Red when: the retriever ignores top_k`. For a bug, commit the failing test and its fix together.

## Write a test

1. Write the defect in one sentence. It becomes a line of the `Catches:` list.
2. Find the interface where a caller meets the defect, and choose the tier.
3. Look for a file that already owns this interface. Add the test there.
4. Write the test and see it fail for that reason (rule 12).
5. Make it pass. Then run the file three times with `-n 4`, because the order must not matter.
6. Look at its time with `--durations=0`. A test of more than 10 seconds needs a reason that you can name.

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
| `with lane.failing_requests_with("flat", "embeddings", status=500):` | Each request that holds this text fails until the block ends. Use it when the code sends several requests at once, because the one-time answers go by arrival |
| `lane.answer_next("embeddings", {...})` | The next request gets this answer. Several calls queue up in their order. `delay_seconds` makes it slow |
| `lane.drop_next("batches")` | The provider receives the next request and closes the connection |
| `lane.requests_to("batches")` | The requests that arrived, the oldest first |
| `await lane.wait_for_requests("batches", 2)` | Waits until the second request arrived |
| `lane.pace("embeddings", median_milliseconds=60, sigma=0.3)` | Each healthy answer waits a random time, as a real provider does. The benchmark uses it |
| `lane.call_times()` | When each answered request started and ended |

The scenarios are `ok`, `unauthorized`, `rate-limited`, `server-error`, `connection-reset`, `slow`, `malformed` and `empty`. The vector of a text is its topic (`refund` or `shipping`), so a test knows which passage a search must return. The answers are in `testing/wiremock/mappings/`. Do not add a WireMock scenario with a fixed name to these files: its state belongs to the whole container.

## The test server

`running_server` serves the ordinary flows of one worker, and `running_lane` is its provider. A start takes 5 to 15 seconds, so only a test that stops the server, creates its admin or changes its settings takes a private one from `start_server({...})`. Both read no `.env`.

- Keep the bootstrap off on a server that uses a shared store. The bootstrap deletes each collection whose knowledge base is not on its own disk.
- Compare counts of `running_lane` with the count before the test, because the lane keeps the requests of the tests before it.
- To see which contender sent a request, give its answer model a name with `unique_name`. Each unknown model answers as `careful`.
- Send `scoring.hallucination_check=false` with an experiment. The check downloads a local model.

## The stores with no contract run

Pinecone and S3 Vectors exist only in the cloud, so no test runs on them.

## Review a test

1. Does the `Catches:` list name a defect that matters, and does the commit message say which defect turned the test red?
2. Does the test stay green when the code changes its shape and keeps its behavior?
3. Does another test already fail for the same defect? Then one of them goes.
4. Which wrong answer does the assertion still accept?
