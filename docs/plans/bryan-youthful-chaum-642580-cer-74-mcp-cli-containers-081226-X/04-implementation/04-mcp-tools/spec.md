# MCP tools

| | |
|---|---|
| **What changes** | An MCP server `ragson-mcp` exposes every capability of the web UI as about 55 curated tools, one prompt and one resource. |
| **Who notices** | Agents (Claude Code and other MCP clients) and the users who work through them. |
| **Files** | 16 new · 0 edited · 0 deleted |
| **Depends on** | [Agent package](../03-agent-package/spec.md), [Experiment report API](../01-experiment-report-api/spec.md) |

## Today → Proposed

**Today.** An agent cannot create a knowledge base, an index, a testset or an experiment. It cannot tell the user where to look.

**Proposed.** The agent registers `http://localhost:8765/mcp` once. It then runs the whole comparison flow and receives the UI URL of each object it creates. When a connection needs a secret, the agent receives the exact `ragson` command for the user.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/agent-interface/src/ragson_agent/mcp/__init__.py` | `NEW` | `~+0` | Package marker. |
| `apps/agent-interface/src/ragson_agent/mcp/server.py` | `NEW` | `~+70` | `build_server(settings, api)`, the lifespan that owns `RagsonApi`, and `main()` with Streamable HTTP. |
| `apps/agent-interface/src/ragson_agent/mcp/annotations.py` | `NEW` | `~+20` | `READ_ONLY`, `CREATES`, `CHANGES`, `DESTRUCTIVE` annotation dicts. |
| `apps/agent-interface/src/ragson_agent/mcp/tool_errors.py` | `NEW` | `~+40` | `api_errors_to_tool_errors()`: turns `RagsonApiError` into `ToolError` with the API detail and a next step. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/status.py` | `NEW` | `~+90` | `get_status`, `list_inbox_files`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/catalog.py` | `NEW` | `~+80` | `list_architectures`, `list_query_enrichment_techniques`, `get_index_options`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/knowledge_bases.py` | `NEW` | `~+220` | Knowledge base, draft and file tools. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/indexes.py` | `NEW` | `~+130` | Index tools and chunking preview. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/testsets.py` | `NEW` | `~+230` | Testset, case and generation tools. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/experiments.py` | `NEW` | `~+240` | Experiment, report, case and duel tools. |
| `apps/agent-interface/src/ragson_agent/mcp/experiment_views.py` | `NEW` | `~+140` | Slim projections: `CaseRow`, `CaseDetail`, case filters and pages. |
| `apps/agent-interface/src/ragson_agent/mcp/parameter_sweep.py` | `NEW` | `~+80` | `sweep_contenders(baseline, parameter, values)`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/query.py` | `NEW` | `~+70` | `ask_question`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/providers.py` | `NEW` | `~+230` | Provider connection, role default and local model tools. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/infrastructure.py` | `NEW` | `~+170` | Store connection, store default and database copy tools. |
| `apps/agent-interface/src/ragson_agent/mcp/connection_commands.py` | `NEW` | `~+70` | `cli_command_for(domain, connection_type, fields)`: the shell-quoted `ragson` command. |
| `apps/agent-interface/src/ragson_agent/mcp/guidance.py` | `NEW` | `~+90` | Prompt `compare_rag_configurations` and resource `ragson://status`. |

## Steps

### Unit 7 — `feat(mcp): serve status, catalog and knowledge base tools`

- [ ] **22. Write the server shell.** `build_server` creates `FastMCP("ragson", instructions=...)` and registers every tool module. `main()` runs `mcp.run(transport="http", host, port, path="/mcp")`.
    - *Done when* `uv run ragson-mcp` answers `tools/list` on `http://127.0.0.1:8765/mcp`.
- [ ] **23. Map API errors to tool errors.** A 4xx becomes `ToolError` with the API `detail`. A `BackendUnreachableError` says "Start Ragson with `make up`". A 401 says "ADMIN_API_TOKEN in .env does not match the server".
    - *Done when* a call with a wrong token returns `isError: true` with that sentence.
- [ ] **24. Add the status and catalog tools.** See the tool table.
    - *Done when* `get_status` on a fresh install reports `setup_required: true` and the command `ragson setup`.
- [ ] **25. Add the knowledge base tools.** Uploads read files through `Inbox.resolve`. Each tool that starts a draft returns `review_url`.
    - *Done when* `create_knowledge_base_draft` with two inbox files returns a draft with status `pending` and a review URL.

> [!WARNING]
> Refuse absolute paths, `..` parts and symbolic links that leave the inbox. The tool reads files from the host disk for an agent.

### Unit 8 — `feat(mcp): add index and testset tools`

- [ ] **26. Add the index tools.** `build_index` returns `index_id`, `status` and `knowledge_base_url` with `tab=indexes`.
    - *Done when* `get_index_build` reports `ready` after the build, with the progress steps of CER-102 passed through as they are.
- [ ] **27. Add the testset tools.** `generate_testset` returns `generation_id` and `tracking_url`. `get_testset_generation` returns `testset_id` and `testset_url` when it completes.
    - *Done when* a generated testset is listed by `list_testsets`.

### Unit 9 — `feat(mcp): add experiment, sweep and query tools`

- [ ] **28. Add `create_experiment`.** Validate the input with `ExperimentInput` (Contracts). Fill `baseline_contender_id` with the first contender when it is missing. Return `ExperimentStarted`.
    - *Done when* the call returns `tracking_url` with `view=questions` and `results_url` with `view=overview`.
- [ ] **29. Add `get_experiment`.** Read `GET /experiments/{id}/report` and the slim header of `GET /experiments/{id}`. Return the report, names of the contenders and both URLs.
    - *Done when* a running experiment returns `progress` and a finished one returns `verdict` and `standings`.
- [ ] **30. Add the case tools.** `list_experiment_cases` pages the cases (default 20, maximum 100) with the filters of the Questions tab. `get_experiment_case` returns one case with answers, passages (text cut to 1,500 characters), judge scores and stage latency.
    - *Done when* a 200-case experiment returns 10 pages of 20 rows with `next_offset`.
- [ ] **31. Add `get_duel`, `compare_experiments` and `rescore_experiment`.**
    - *Done when* `get_duel` returns the same case list as the duel drawer of the UI.
- [ ] **32. Add `create_parameter_sweep`.** Copy the baseline contender once per value. Set the value at `parameters[strategy][parameter]`, or at `query_enrichment` for a dotted name such as `query_enrichment.expansion.query_count`. Name each contender `"<parameter> = <value>"`.
    - *Done when* a sweep of `top_k` over `[3, 5, 8]` creates one experiment with three contenders.
- [ ] **33. Add `ask_question`.** Send `POST /rag/execute`. Return the answer, the passages (cut), `latency_breakdown`, the cost and the enrichment summary.
    - *Done when* the tool answers a question on the default index.

> [!WARNING]
> Never return the raw `GET /experiments/{id}` body. A finished experiment is 1-5 MB and fills the context of the agent.

### Unit 10 — `feat(mcp): add provider and infrastructure tools`

- [ ] **34. Add the provider tools.** See the tool table. `prepare_provider_connection` reads `GET /providers/types`. If the type has a secret field, it returns `CliCommand`. Otherwise it creates the connection.
    - *Done when* `prepare_provider_connection("openai", ...)` returns `ragson providers add openai --name ... --capability llm`, and `prepare_provider_connection("ollama", ...)` returns the new connection.
- [ ] **35. Add the infrastructure tools.** `set_store_defaults` sends `PUT /infrastructure/defaults`. It returns `reindex_started` and `database_copy_started`, and the store chooser URL.
    - *Done when* `get_database_copy` reports `succeeded` after a switch with `copy_database_data=true`.

> [!WARNING]
> Never add a `secrets` argument to any tool. A tool that accepts a secret puts it in the context of the agent and in the logs of the client.

### Unit 11 — `feat(mcp): publish the workflow prompt and status resource`

- [ ] **36. Add the prompt and the resource.** The prompt takes `goal` and optional `knowledge_base_id`. It lists the order: status, knowledge base, index, testset, experiment, report, URLs.
    - *Done when* `prompts/get compare_rag_configurations` returns the steps with the tool names.

## Tool table

Annotations: **R** read only, **C** creates, **U** changes, **D** destructive (`destructiveHint=true`). Every tool returns a pydantic model, so FastMCP sends `structuredContent`.

| Tool | Ann. | API | Returns a URL |
|---|---|---|---|
| `get_status` | R | `/health`, `/auth/session`, `/providers/defaults`, `/infrastructure/defaults` | setup, Models |
| `list_inbox_files` | R | local inbox | |
| `list_architectures` | R | `GET /rag/strategies/parameters` | |
| `list_query_enrichment_techniques` | R | `GET /rag/query-enrichment` | |
| `get_index_options` | R | `/knowledge-bases/chunkers`, `/file-handling`, `/organisers` | |
| `list_knowledge_bases` | R | `GET /knowledge-bases` | each knowledge base |
| `get_knowledge_base` | R | `/{id}/status`, `/{id}/indexes`, `/{id}/files` | details |
| `create_knowledge_base_draft` | C | `POST /{id}/draft` (multipart) | draft review |
| `add_documents` | C | `POST /{id}/draft` with `composer=None` | draft review |
| `import_okf_bundle` | C | `POST /{id}/draft/import` (multipart) | draft review |
| `get_knowledge_base_draft` | R | `GET /{id}/draft` | draft review |
| `publish_knowledge_base_draft` | U | `POST /{id}/draft/publish` | chunking step |
| `discard_knowledge_base_draft` | D | `DELETE /{id}/draft` | |
| `read_knowledge_base_file` | R | `GET /{id}/files/{path}` or draft file | |
| `update_knowledge_base` | U | `PATCH /{id}` | details |
| `delete_knowledge_bases` | D | `POST /knowledge-bases/batch-delete` | |
| `preview_chunking` | R | `POST /{id}/chunking-preview` | |
| `build_index` | C | `POST /{id}/indexes` | details, `tab=indexes` |
| `list_indexes` / `get_index_build` | R | `GET /{id}/indexes?every_embedding_model=true` | |
| `set_default_index` | U | `POST /{id}/indexes/{index_id}/default` | |
| `delete_indexes` | D | `POST /{id}/indexes/batch-delete` | |
| `list_testsets` / `get_testset` | R | `GET /testsets`, `GET /testsets/{id}` | testset |
| `create_testset` | C | `POST /testsets` | testset |
| `import_testset_file` | C | `POST /testsets/import-file` (inbox file) | testset |
| `generate_testset` | C | `POST /testsets/generations` | generation |
| `get_testset_generation` | R | `GET /testsets/generations/{id}` | generation, testset |
| `update_testset` | U | `PATCH /testsets/{id}`, `PUT /{id}/knowledge-bases` | testset |
| `upsert_testset_cases` | U | `POST` / `PATCH /testsets/{id}/cases[/{case_id}]` | testset |
| `delete_testset_cases` | D | `DELETE /testsets/{id}/cases/{case_id}` | |
| `export_testset` | R | `GET /testsets/{id}/export` | |
| `delete_testsets` | D | `POST /testsets/batch-delete` | |
| `get_experiment_defaults` | R | `/experiments/execution-defaults`, `/providers/defaults` | |
| `create_experiment` | C | `POST /experiments` | tracking, results |
| `create_parameter_sweep` | C | `POST /experiments` | tracking, results |
| `list_experiments` | R | `GET /experiments` | each experiment |
| `get_experiment` | R | `GET /experiments/{id}/report` + header | tracking, results |
| `list_experiment_cases` | R | `GET /experiments/{id}` (projected) | question view |
| `get_experiment_case` | R | `GET /experiments/{id}` (one case) | `?question=` |
| `get_duel` | R | `GET /experiments/{id}/duel` | `?duel=` |
| `compare_experiments` | R | `GET /experiments/{id}/comparison` | |
| `rescore_experiment` | U | `POST /experiments/{id}/rescore` | results |
| `ask_question` | R | `POST /rag/execute` | |
| `list_provider_types` | R | `GET /providers/types` | |
| `list_provider_connections` | R | `GET /providers/connections` | each connection |
| `prepare_provider_connection` | C | `POST /providers/connections` when no secret | connection or new |
| `update_provider_connection` | U | `PATCH /providers/connections/{id}` (no secrets) | connection |
| `test_provider_connection` | U | `POST /providers/connections/{id}/test` | connection |
| `list_provider_models` | R | `GET /providers/connections/{id}/models` | |
| `get_role_defaults` / `set_role_defaults` | R / U | `GET` / `PUT /providers/defaults` | role |
| `list_local_models` / `download_local_model` | R / C | `/providers/local-models[/download]` | |
| `delete_local_model` | D | `DELETE /providers/local-models` | |
| `delete_provider_connections` | D | `POST /providers/connections/batch-delete` | |
| `list_infrastructure_types` / `list_infrastructure_connections` | R | `/infrastructure/types`, `/connections` | |
| `prepare_infrastructure_connection` | C | `POST /infrastructure/connections` when no secret | connection or new |
| `update_infrastructure_connection` / `test_infrastructure_connection` | U | `PATCH` / `POST .../test` | connection |
| `get_store_defaults` / `set_store_defaults` | R / U | `GET` / `PUT /infrastructure/defaults` | store chooser |
| `get_database_copy` | R | `GET /infrastructure/database-copy` | |
| `delete_infrastructure_connections` | D | `POST /infrastructure/connections/batch-delete` | |

Not exposed: `/auth/sign-in`, `/auth/sign-out`, `/auth/password` (they need a cookie session) and `/knowledge-bases/{id}/ingest` (the UI does not use it). `/auth/setup` is in the CLI.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/agent-interface/src/ragson_agent/mcp/tools/experiments.py` (new)

```python
def register_experiment_tools(mcp: FastMCP, *, api: RagsonApi, urls: UiUrls) -> None:
    @mcp.tool(annotations=CREATES)
    async def create_experiment(experiment: ExperimentInput) -> ExperimentStarted:
        """Start a tournament of 1-12 contenders on one testset. Returns at once.

        Poll get_experiment with the returned id. Give the user results_url: the
        UI is the best place to read the results.
        """
        with api_errors_to_tool_errors():
            submission = await api.post("/experiments", json=experiment.request_body())
        started = ExperimentSubmission.model_validate(submission)
        return ExperimentStarted(
            experiment_id=started.experiment_id,
            status=started.status,
            run_count=experiment.run_count(),
            tracking_url=urls.experiment(started.experiment_id, view="questions"),
            results_url=urls.experiment(started.experiment_id, view="overview"),
            next_step="Call get_experiment until status is completed or failed.",
        )

    @mcp.tool(annotations=READ_ONLY)
    async def get_experiment(experiment_id: str, tie_break: TieBreak = "latency") -> ExperimentState:
        """Status, progress and, when finished, verdict, standings and price of quality."""
        ...
```

### `apps/agent-interface/src/ragson_agent/mcp/tools/providers.py` (new)

```python
    @mcp.tool(annotations=CREATES)
    async def prepare_provider_connection(
        provider_type: str,
        display_name: str,
        capabilities: list[str],
        settings: dict[str, str] | None = None,
    ) -> ConnectionCreated | CliCommand:
        """Connect a model provider.

        If the provider needs a secret (an API key), this tool does not take it.
        It returns a command: show it to the user and ask them to run it in a
        terminal. The command asks for the secret with a hidden prompt.
        """
        provider_types = await provider_types_of(api)
        spec = provider_types.require(provider_type)
        if spec.secret_field_names:
            return CliCommand(
                command=cli_command_for("providers", provider_type, display_name, capabilities, settings, web_url=settings_.web_url),
                ui_url=urls.new_provider_connection(provider_type=provider_type),
                reason=f"{spec.label} needs {', '.join(spec.secret_field_names)}. The user enters it, not the agent.",
            )
        ...  # POST /providers/connections with secrets={}
```

> [!DECISION]
> The command is built with `shlex.join`, so a display name with spaces or quotes stays one argument.

### `apps/agent-interface/src/ragson_agent/mcp/experiment_views.py` (new)

```python
class CaseFilter(StrEnum):
    ALL = "all"
    DISAGREE = "disagree"
    BASELINE_NOT_RIGHT = "baseline_not_right"
    NOBODY_RIGHT = "nobody_right"

def case_rows(experiment: ExperimentPayload, *, case_filter: CaseFilter, order: CaseOrder) -> list[CaseRow]: ...
def case_page(rows: Sequence[CaseRow], *, offset: int, limit: int) -> CasePage: ...
def case_detail(experiment: ExperimentPayload, case_id: str, *, passage_characters: int = 1_500) -> CaseDetail: ...
```

> [!DECISION]
> The case filters follow the Questions tab: a run is right when the judge correctness is at least 0.5, or, without a judge, when every gate passed.

## Contracts

```python
class ContenderInput(BaseModel):
    contender_id: str = Field(pattern=r"^[A-Za-z0-9_-]+$", max_length=64)
    name: str | None = Field(default=None, max_length=120)
    strategy: Literal["simple", "hybrid_bm25", "hybrid_bm25_rerank", "evidence_judge", "knowledge_graph", "agentic"]
    index_id: str = "default"
    parameters: dict[str, JsonValue] = {}          # only the changed values of this strategy
    query_enrichment: dict[str, dict[str, JsonValue]] = {}   # a key turns the technique on
    models: ContenderModels = ContenderModels()    # llm, enrichment_llm, embedding: {connection_id, model}

class ExperimentInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    knowledge_base_id: str
    testset_id: str
    contenders: list[ContenderInput] = Field(min_length=1, max_length=12)
    baseline_contender_id: str | None = None
    judge_model: ModelSelection | None = None      # the shared decision role
    case_ids: list[str] | None = None
    max_concurrent_runs: int | None = Field(default=None, ge=1, le=16)

    def request_body(self) -> JsonObject: ...       # parameters nested as {strategy: {...}}, providers as roles

class ExperimentStarted(BaseModel):
    experiment_id: str
    status: str
    run_count: int
    tracking_url: str
    results_url: str
    next_step: str

class ExperimentState(BaseModel):
    experiment_id: str
    name: str
    status: str
    contenders: list[ContenderLabel]               # id, number, name, strategy, index_id
    report: JsonObject                             # ExperimentReport of module 01, as returned
    tracking_url: str
    results_url: str
    next_step: str | None

class CliCommand(BaseModel):
    command: str                                   # e.g. ragson providers add openai --name "OpenAI" --capability llm
    ui_url: str
    reason: str
    after: str = "When the user confirms, call list_provider_connections."
```
