# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Control pleno
- **Detail Level**: Neutral

## 🤝 Coordination with other sessions

The BatchEmbeddings session (CER-102, branch `1878bj/cer-102-use-batch-api-to-embeed-and-create-the`) is the only branch that merges soon. It has no PR yet.

- No new route and no schema change. `POST /knowledge-bases/{id}/indexes` uses a provider Batch API on its own.
- New index build progress step `embedding_batch`, between `chunking` and `embedding`.
- A shutdown stops an index build with status `failed` and the error "index build stopped by a server shutdown; it resumes on the next start". The server resumes it on boot.
- New settings: `EMBEDDING_BATCHES_ENABLED`, `EMBEDDING_BATCH_MIN_CHUNKS`, `EMBEDDING_BATCH_POLL_INTERVAL_SECONDS`.
- It removes the MongoDB app database: `docker-compose.yml`, `.env.example` and the `pymongo` dependency change.

## 💬 Q&A and Rationale

### 🏗️ Architecture

**Q:** Where does the MCP server and CLI code live?
**A:** New package `apps/mcp`.
**Decision:** A new uv workspace package. It is a thin httpx client of `rag_server` and never imports it. All jobs live in the memory of the API process, so a separate process must use the HTTP API.
**Rejected:** Mounting inside `rag_server` bypasses the HTTP guards and error mapping.

**Q:** How do agents connect to the MCP server?
**A:** Streamable HTTP service.
**Decision:** An always-on service at `http://localhost:8765/mcp`. Registration is `claude mcp add --transport http ragson http://localhost:8765/mcp`.
**Rejected:** stdio starts one process per client session and does not fit the container stack.

**Q:** How are the tools built from the 76 API routes?
**A:** Hand-written curated tools.
**Decision:** Tools grouped by task, with slim outputs, UI URLs and clear descriptions.
**Rejected:** `FastMCP.from_openapi` gives huge payloads and weak descriptions; its maintainers advise against it.

**Q:** How does the MCP server and CLI authenticate to `rag_server`?
**A:** Auto-generated `ADMIN_API_TOKEN`.
**Decision:** `scripts/ensure-env.sh` writes a random token into `.env` when it is empty. Server, MCP and CLI read it.
**Rejected:** A manual token adds a setup step; a CLI session cookie needs origin handling.

**Q:** What are the names?
**A:** `ragson-agent` / `ragson` + `ragson-mcp`.
**Decision:** Folder `apps/agent-interface`, distribution `ragson-agent`, import `ragson_agent`, commands `ragson` and `ragson-mcp`.

### 🐳 Containers and make

**Q:** Which parts run in containers?
**A:** Everything in compose.
**Decision:** New images for the server, the web UI and the agent package. One compose file starts infrastructure, server, web and MCP.

**Q:** What does `make` start?
**A:** `make up` for the full stack, and keep `make dev`.
**Decision:** `make up` builds and starts the container stack. `make dev` keeps hot reload on the host and also starts `ragson-mcp`.

**Q:** How does the web UI run in its container?
**A:** Static build + Caddy proxy.
**Decision:** `vite build` output served by Caddy. Caddy strips `/api` and proxies to `server:8000`, as the Vite proxy does.

**Q:** Which default infrastructure starts?
**A:** Qdrant + SQLite + FTS5; Neo4j by profile.
**Decision:** Qdrant is the default vector store in both `make up` and `make dev` (`VECTOR_STORE_CONNECTION_ID=env:qdrant`). Chroma moves to the `chroma` profile. Neo4j moves to the `graph` profile.
**Rejected:** Keeping Chroma for `make dev` and Qdrant for `make up` re-embeds every index at each switch, because both share `./data`.

**Q:** Which host ports does the stack use?
**A:** New ports, no clash with `make dev`.
**Decision:** Web `127.0.0.1:8080`, MCP `127.0.0.1:8765`. The API port is not published; Caddy proxies `/api`.

**Q:** Where does the stack keep its data?
**A:** The same `./data` as `make dev`.
**Decision:** Bind mounts of `./data` and `./evaluation_testsets`. `make up` refuses to start while the `make dev` ports listen.
**Rejected:** Separate volumes split the knowledge bases and experiments in two.

**Q:** How does CER-74 handle the open CER-102?
**A:** Plan on develop, rebase after CER-102.
**Decision:** The compose and `.env.example` units assume no MongoDB and list the `EMBEDDING_BATCH_*` settings.

### 🔐 CLI and secrets

**Q:** What does the CLI cover?
**A:** Secrets and setup only.
**Decision:** `ragson setup`, `ragson providers add|update`, `ragson infrastructure add|update`, and `ragson mcp-command`. The MCP covers everything else.

**Q:** Which framework?
**A:** Typer.
**Decision:** Typer becomes a direct dependency of `ragson-agent`.

**Q:** How does the CLI receive a secret?
**A:** Hidden prompt, stdin as an option.
**Decision:** The default is a hidden prompt. `--secret-stdin` reads one value from a pipe. A secret is never a command-line flag.

**Q:** What does the MCP do when a connection needs a secret?
**A:** The tool returns the exact CLI command.
**Decision:** `prepare_provider_connection` and `prepare_infrastructure_connection` return the CLI command and the UI link. A connection type without secret fields is created directly.
**Rejected:** URL-mode elicitation is not confirmed in Claude Code; form elicitation of secrets breaks the MCP specification.

**Q:** How does the user create the first admin?
**A:** `ragson setup`.
**Decision:** The server also writes the setup token to `data/auth/setup-token` (mode 0600) and deletes it after setup. The CLI reads it from the shared `./data`, asks the username and a hidden password, and calls `POST /auth/setup`. The CLI asks for the token when the file is missing.

### 🧪 Experiments and results

**Q:** How does `create_experiment` give the agent the execution data?
**A:** Return at once + a status tool.
**Decision:** `create_experiment` returns `experiment_id`, `tracking_url`, `results_url` and the run counts. `get_experiment` returns status, progress and, when finished, the verdict and standings.

**Q:** How much result data does the MCP return?
**A:** Summary + paged cases.
**Decision:** `get_experiment` returns the report. `list_experiment_cases` pages cases with the UI filters. `get_experiment_case` returns one case with its passages.

**Q:** Where does the MCP get the verdict, win rates and progress?
**A:** Add a server endpoint.
**Decision:** `GET /experiments/{id}/report?tie_break=` and `GET /experiments/{id}/duel?...` in `rag_server`.

**Q:** Does the web UI also use the endpoint?
**A:** The UI switches too, in this change.
**Decision:** The Experiments result screen reads the report and the duel endpoints. The TypeScript result logic is removed.

**Q:** Which parts move to the server?
**A:** Progress, verdict, tournament win rates, quality frontier.
**Decision:** All four, plus the category win rates, because `category-comparison.ts` calls `standings`.

**Q:** Does the MCP include `ask_question` (`POST /rag/execute`)?
**A:** Yes.

**Q:** Does the MCP get a single-variable sweep helper?
**A:** Yes, `create_parameter_sweep`.
**Decision:** One baseline contender, one parameter, a list of values. It builds the contenders and calls the same create path.

### 🧰 MCP surface

**Q:** Does the MCP include delete actions?
**A:** Yes, with `destructiveHint`.

**Q:** How is the MCP endpoint protected?
**A:** Bind to `127.0.0.1`, no MCP auth.

**Q:** Does the MCP publish guide content?
**A:** One workflow prompt + a status resource.
**Decision:** Prompt `compare_rag_configurations` and resource `ragson://status`.

**Q:** How does an agent give documents to the MCP container?
**A:** A mounted inbox folder.
**Decision:** Compose mounts `./data/inbox` read-only at `/inbox`. Tools take paths relative to it and refuse any path outside it.

### 🤖 Decisions taken by the agent

- The tie-break is a query parameter of the report; the frontier is computed for both price axes in one response.
- The duel case list is its own endpoint, because 12 contenders on 1000 cases gives 66,000 case outcomes.
- The CLI and the host MCP reach the API through the web URL plus `/api` (Caddy on 8080, Vite on 5174). The MCP container uses `RAGSON_API_URL=http://server:8000`.
- The MCP returns the CLI command with `--web-url` only when its own web URL differs from the default `http://localhost:8080`.
