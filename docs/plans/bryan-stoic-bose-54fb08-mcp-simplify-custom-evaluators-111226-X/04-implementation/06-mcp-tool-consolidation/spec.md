# MCP: tool consolidation

| | |
|---|---|
| **What changes** | The MCP server goes from 66 tools to 19, and it has no provider or store tools. |
| **Who notices** | The agents that connect to the MCP server, and the Tools tab of the MCP screen. |
| **Files** | 3 new · 11 edited · 4 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** 66 tools in 9 groups. Many tools read the same endpoint, and providers and stores mirror each other in 21 tools. Six tools delete records.

**Proposed.** 19 tools that follow the comparison workflow. One read tool per record kind takes an optional id: no id lists, an id gives the detail. One `delete` tool takes a `kind`. One `get_job` tool reads any long job. Provider and store administration stays in the console.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/agent-interface/src/ragson_agent/mcp/server.py` | `EDIT` | `+10 −11` | New registrations and new instructions. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/status.py` | `EDIT` | `~+30 −20` | `get_status` also returns the execution defaults and the inbox files. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/catalog.py` | `EDIT` | `~+35 −30` | `get_catalog(sections)` replaces three tools. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/knowledge_bases.py` | `EDIT` | `~+90 −170` | `get_knowledge_base`, `upload_documents`, `finish_draft`, `read_knowledge_base_file`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/indexes.py` | `EDIT` | `~+20 −150` | `preview_chunking`, `build_index`. Index reads move to `get_knowledge_base`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/testsets.py` | `EDIT` | `~+110 −190` | `get_testset`, `create_testset(source)`, `edit_testset`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/experiments.py` | `EDIT` | `~+90 −160` | `create_experiment(sweep)`, `get_experiment`, `get_experiment_case`, `compare`, `rescore_experiment`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/query.py` | `EDIT` | `~+2 −1` | `ask_question` declares that it reaches model providers. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/records.py` | `NEW` | `~+70` | `delete(kind, ids)`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/jobs.py` | `NEW` | `~+80` | `get_job(kind, id)`. |
| `apps/agent-interface/src/ragson_agent/mcp/schemas/jobs.py` | `NEW` | `~+40` | `JobKind`, `JobReport`. |
| `apps/agent-interface/src/ragson_agent/mcp/schemas/*.py` | `EDIT` | `~+60 −40` | Inputs of the merged tools (`UploadSource`, `TestsetSource`, `SweepInput`, `TestsetEdit`). |
| `apps/agent-interface/src/ragson_agent/mcp/annotations.py` | `EDIT` | `~+3 −0` | `RUNS_MODELS`: read-only, open world. |
| `apps/agent-interface/src/ragson_agent/mcp/tool_errors.py` | `EDIT` | `~+3 −3` | Hints name the new tools. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/providers.py` | `DELETE` | `~−271` | Provider admin leaves MCP. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/infrastructure.py` | `DELETE` | `~−223` | Store admin leaves MCP. |
| `apps/agent-interface/src/ragson_agent/mcp/connection_commands.py` | `DELETE` | `~−39` | Only the deleted tools used it. |
| `apps/agent-interface/src/ragson_agent/mcp/schemas/connections.py` | `DELETE` | `~−60` | Only the deleted tools used it. |

## Steps

### Unit 15 — `refactor(mcp): merge the read tools`

- [ ] **1. Merge the status reads.** `get_status` adds `execution_defaults` and `inbox_files`. Remove `get_role_defaults`, `get_store_defaults`, `get_experiment_defaults` and `list_inbox_files`.
    - *Done when* one `get_status` call returns health, defaults and inbox files.
- [ ] **2. Merge the catalog.** `get_catalog(sections: list[CatalogSection] | None = None)` returns the sections asked, all by default. Remove `list_architectures`, `list_query_enrichment_techniques` and `get_index_options`.
    - *Done when* `get_catalog(sections=["architectures"])` calls only `GET /rag/strategies/parameters`.
- [ ] **3. Merge the knowledge base reads.** `get_knowledge_base(knowledge_base_id=None)` lists without an id. With an id, it returns the detail, every index with its build status, the first 50 files and the draft status. Remove `list_knowledge_bases`, `get_knowledge_base_draft`, `list_indexes` and `get_index_build`.
    - *Done when* a building index shows its progress in `get_knowledge_base`.
- [ ] **4. Merge the testset and experiment reads.** `get_testset(testset_id=None, knowledge_base_id=None, as_import_file=False)` replaces `list_testsets`, `get_testset` and `export_testset`. `get_experiment(experiment_id=None, knowledge_base_id=None, tie_break)` replaces `list_experiments` and `get_experiment`. `get_experiment_case(experiment_id, case_id=None, contender=None, ...)` pages the cases without a case id, gives one case with a case id, and gives the audit with a contender. `compare(experiment_id, with_experiment_id=None, first_contender_id=None, second_contender_id=None)` replaces `compare_experiments` and `get_duel`.
    - *Done when* `compare` with two contender ids returns the duel, and with a second experiment id returns the comparison.
- [ ] **5. Add `get_job`.** `get_job(kind, job_id, knowledge_base_id=None)` reads an index build, a testset generation or an experiment, and returns `JobReport` with the status, the progress, the UI URL and the next step.
    - *Done when* `get_job(kind="testset_generation", job_id=...)` returns the same state as `GET /testsets/generations/{id}`.

> [!WARNING]
> Never return a list that grows with the data without a limit. Keep the case pages (`limit` max 100) and the file list (first 50) of today.

### Unit 16 — `refactor(mcp): merge the write tools and add one delete tool`

- [ ] **6. Merge the uploads.** `upload_documents(knowledge_base_id, source)` takes `UploadSource`: `new` (inbox paths, title, composer, language model), `add` (inbox paths) or `okf_bundle` (inbox folder, title). `finish_draft(knowledge_base_id, action: "publish" | "discard")` replaces two tools.
    - *Done when* the three sources post to the same endpoints as the three old tools.
- [ ] **7. Merge the testset writes.** `create_testset(name, knowledge_base_id, source)` takes `TestsetSource`: `cases`, `file` or `generate`. `edit_testset(testset_id, edit)` takes optional metadata, `upsert_cases` and `delete_case_ids`.
    - *Done when* `create_testset` with `generate` returns the generation job id.
- [ ] **8. Merge the experiment writes.** `create_experiment(experiment, sweep=None)` builds the contenders of a sweep with `sweep_contenders` when `sweep` is set. Remove `create_parameter_sweep`.
    - *Done when* a sweep with 3 values creates an experiment with 3 contenders.
- [ ] **9. Add `delete`.** `delete(kind, ids, knowledge_base_id=None)` maps each kind to its batch-delete endpoint. Kinds: `knowledge_bases`, `indexes`, `testsets`, `experiments`. Remove the five delete tools of these kinds.
    - *Done when* `delete(kind="indexes", ...)` without `knowledge_base_id` returns a tool error that names the missing argument.
- [ ] **10. Drop the remaining edits.** Remove `update_knowledge_base` and `set_default_index`. A contender names its index, so the default index does not change a comparison.
    - *Done when* the tool list matches the Contracts section, except `save_evaluator` (module 08).

### Unit 17 — `refactor(mcp): remove provider and store administration`

- [ ] **11. Delete the admin tools.** Delete `providers.py`, `infrastructure.py`, `connection_commands.py` and `schemas/connections.py`. `get_status` keeps the role and store defaults as read-only facts.
    - *Done when* `lint-imports` and `pyright` pass on `apps/agent-interface`, and `/status` reports 19 tools.
- [ ] **12. Point the hints to the console.** Every `next_step` that named a provider or store tool now names the console screen with its URL (`ui_urls`).
    - *Done when* no string in `ragson_agent/mcp` names a removed tool.

> [!WARNING]
> Update the tests in `apps/agent-interface/tests` that call removed tools in the unit that removes them. `test_no_tool_takes_a_secret` stays valid and needs no change.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/agent-interface/src/ragson_agent/mcp/server.py`

```diff
--- a/apps/agent-interface/src/ragson_agent/mcp/server.py
+++ b/apps/agent-interface/src/ragson_agent/mcp/server.py
@@ -12,6 +12,6 @@
 from ragson_agent.mcp.tools.indexes import register_index_tools
-from ragson_agent.mcp.tools.infrastructure import register_infrastructure_tools
+from ragson_agent.mcp.tools.jobs import register_job_tools
 from ragson_agent.mcp.tools.knowledge_bases import register_knowledge_base_tools
-from ragson_agent.mcp.tools.providers import register_provider_tools
 from ragson_agent.mcp.tools.query import register_query_tools
+from ragson_agent.mcp.tools.records import register_record_tools
 from ragson_agent.mcp.tools.status import register_status_tools
@@ -23,7 +23,6 @@ SERVER_NAME
-INSTRUCTIONS = """Ragson compares RAG pipeline configurations on the same testset.
-Start with get_status. The usual order: a knowledge base (upload inbox files as a draft,
-publish it), an index (build_index), a testset (create, import or generate), then an
-experiment (create_experiment or create_parameter_sweep), and its report (get_experiment).
-Every tool that creates or tracks work returns a UI URL: give it to the user, the UI is the
-best place to read results. You never handle secrets: for a connection that needs one,
-prepare_provider_connection returns a command for the user to run in a terminal."""
+INSTRUCTIONS = """Ragson compares RAG pipeline configurations on the same testset.
+Start with get_status. The usual order: a knowledge base (upload_documents, then
+finish_draft), an index (build_index), a testset (create_testset), then an experiment
+(create_experiment) and its result (get_experiment). Read a long job with get_job.
+Every tool that creates or tracks work returns a UI URL: give it to the user.
+Models and stores are set in the console, never through these tools."""
@@ -43,10 +42,10 @@ def build_server
     register_status_tools(mcp)
     register_catalog_tools(mcp)
     register_knowledge_base_tools(mcp)
     register_index_tools(mcp)
     register_testset_tools(mcp)
     register_experiment_tools(mcp)
     register_query_tools(mcp)
-    register_provider_tools(mcp)
-    register_infrastructure_tools(mcp)
+    register_job_tools(mcp)
+    register_record_tools(mcp)
     register_guidance(mcp)
```

> [!DECISION]
> A read tool with an optional id replaces each `list_*` and `get_*` pair. The agent learns one name per record kind, and the list answer and the detail answer keep their own schemas through a union output model.

### `apps/agent-interface/src/ragson_agent/mcp/tools/records.py` (new)

```python
RecordKind = Literal["knowledge_bases", "indexes", "testsets", "experiments"]

BATCH_DELETES: Final[dict[RecordKind, BatchDelete]] = {
    "knowledge_bases": BatchDelete(path="/knowledge-bases/batch-delete", ids_field="knowledge_base_ids"),
    "testsets": BatchDelete(path="/testsets/batch-delete", ids_field="testset_ids"),
    "experiments": BatchDelete(path="/experiments/batch-delete", ids_field="experiment_ids"),
}


async def delete(
    ctx: Context,
    kind: RecordKind,
    ids: Annotated[list[str], Field(min_length=1, max_length=100)],
    knowledge_base_id: str | None = None,
) -> DeleteResult:
    """Delete records of one kind. This can not be undone.

    For indexes, pass knowledge_base_id and the index ids as `<index_id>:<embedding_model>:<store>`
    from get_knowledge_base."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        if kind == "indexes":
            return await _delete_indexes(services, ids, knowledge_base_id)
        batch = BATCH_DELETES[kind]
        payload = await services.api.post(batch.path, json={batch.ids_field: ids})
    return DeleteResult.model_validate(payload)


def register_record_tools(mcp: FastMCP) -> None:
    mcp.tool(delete, annotations=DESTRUCTIVE)
```

> [!WARNING]
> Give each index of `get_knowledge_base` a `delete_id` field in the same `<index_id>:<embedding_model>:<store>` form. The agent must copy the id, never build it.

## Contracts

The 19 tools after this module (module 08 adds `save_evaluator`, for 20):

| Tool | Annotation | Replaces |
|---|---|---|
| `get_status` | read-only | get_status, get_role_defaults, get_store_defaults, get_experiment_defaults, list_inbox_files |
| `get_catalog` | read-only | list_architectures, list_query_enrichment_techniques, get_index_options |
| `get_knowledge_base` | read-only | list_knowledge_bases, get_knowledge_base, get_knowledge_base_draft, list_indexes, get_index_build |
| `upload_documents` | creates | create_knowledge_base_draft, add_documents, import_okf_bundle |
| `finish_draft` | changes | publish_knowledge_base_draft, discard_knowledge_base_draft |
| `read_knowledge_base_file` | read-only | read_knowledge_base_file |
| `preview_chunking` | read-only | preview_chunking |
| `build_index` | creates | build_index |
| `get_testset` | read-only | list_testsets, get_testset, export_testset |
| `create_testset` | creates | create_testset, import_testset_file, generate_testset |
| `edit_testset` | changes | update_testset, upsert_testset_cases, delete_testset_cases |
| `create_experiment` | creates | create_experiment, create_parameter_sweep |
| `get_experiment` | read-only | list_experiments, get_experiment |
| `get_experiment_case` | read-only | list_experiment_cases, get_experiment_case, get_run_audit |
| `compare` | read-only | compare_experiments, get_duel |
| `rescore_experiment` | changes | rescore_experiment |
| `ask_question` | read-only, open world | ask_question |
| `get_job` | read-only | get_testset_generation, and the job part of get_index_build, get_experiment |
| `delete` | destructive | delete_knowledge_bases, delete_indexes, delete_testsets, (new) experiments |

Removed with no replacement in MCP (the console does them): `update_knowledge_base`, `set_default_index`, `get_testset_generation` (now `get_job`), and 19 provider and store tools (the two defaults reads move into `get_status`): `list_provider_types`, `list_provider_connections`, `prepare_provider_connection`, `update_provider_connection`, `test_provider_connection`, `list_provider_models`, `set_role_defaults`, `list_local_models`, `download_local_model`, `delete_local_model`, `delete_provider_connections`, `list_infrastructure_types`, `list_infrastructure_connections`, `prepare_infrastructure_connection`, `update_infrastructure_connection`, `test_infrastructure_connection`, `set_store_defaults`, `get_database_copy`, `delete_infrastructure_connections`.

```python
# schemas/jobs.py
JobKind = Literal["index_build", "testset_generation", "experiment"]

class JobReport(ApiPayload):
    kind: JobKind
    job_id: str
    status: str                 # the server status value, unchanged
    is_finished: bool
    progress: ProgressUpdate | None
    ui_url: str
    next_step: str
```
