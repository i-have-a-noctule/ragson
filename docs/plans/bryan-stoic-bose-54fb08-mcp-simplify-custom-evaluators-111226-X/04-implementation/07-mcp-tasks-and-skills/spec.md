# MCP: tasks and skills (revision 2026-07-28)

| | |
|---|---|
| **What changes** | Long jobs run as MCP tasks, and four skills hold the main workflows of the app. |
| **Who notices** | The agents. Claude Code shows `/ragson:compare-configurations` and three more skills. |
| **Files** | 5 new · 8 edited · 1 deleted |
| **Depends on** | [MCP: tool consolidation](../06-mcp-tool-consolidation/spec.md) |

## Today → Proposed

**Today.** An agent starts a long job and polls a `get_*` tool. The workflow lives in one prompt, `compare_rag_configurations`, and a resource copies `get_status`.

**Proposed.** `build_index`, `create_testset` (generate), `create_experiment` and `rescore_experiment` are task-capable. In a task, the tool waits for the job and reports progress. Without a task, the tool returns the job at once, and `get_job` reads it. Four skills replace the prompt and the resource.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/agent-interface/pyproject.toml` | `EDIT` | `~+1 −1` | `fastmcp[tasks]>=4.2.7,<5`, through `uv add`. |
| `apps/agent-interface/uv.lock` | `EDIT` | `~+40 −0` | Adds `fastmcp-tasks` and Docket. |
| `apps/agent-interface/src/ragson_agent/mcp/server.py` | `EDIT` | `+6 −2` | Registers the tasks extension and the skills provider; drops the guidance. |
| `apps/agent-interface/src/ragson_agent/mcp/job_waiting.py` | `NEW` | `+28` | `finished_in_task`: waits for a job inside an MCP task. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/indexes.py` | `EDIT` | `~+12 −3` | `build_index` is task-capable and returns `JobReport`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/testsets.py` | `EDIT` | `~+12 −3` | `create_testset` is task-capable for the `generate` source. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/experiments.py` | `EDIT` | `~+20 −6` | `create_experiment` and `rescore_experiment` are task-capable. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/jobs.py` | `EDIT` | `~+5 −2` | Exposes `read_job` for `finished_in_task`. |
| `apps/agent-interface/src/ragson_agent/mcp/client_activity.py` | `EDIT` | `~+15 −4` | Records 2026-07-28 clients that send `clientInfo` in `_meta`. |
| `apps/agent-interface/src/ragson_agent/mcp/guidance.py` | `DELETE` | `~−61` | The prompt and the resource go. |
| `apps/agent-interface/src/ragson_agent/mcp/skills/compare-configurations/SKILL.md` | `NEW` | `~+60` | The full loop, from status to verdict. |
| `apps/agent-interface/src/ragson_agent/mcp/skills/build-knowledge-base/SKILL.md` | `NEW` | `~+45` | Inbox files to a published knowledge base with an index. |
| `apps/agent-interface/src/ragson_agent/mcp/skills/make-testset/SKILL.md` | `NEW` | `~+45` | Write, import or generate a testset that can run. |
| `apps/agent-interface/src/ragson_agent/mcp/skills/read-experiment-result/SKILL.md` | `NEW` | `~+50` | The verdict, the disagreements and one audit. |

## Steps

### Unit 18 — `feat(mcp): run long jobs as mcp tasks`

- [ ] **1. Add the tasks extra.** Run `cd apps/agent-interface && uv add "fastmcp[tasks]>=4.2.7,<5"`.
    - *Done when* `uv run python -c "import fastmcp_tasks"` succeeds in `apps/agent-interface`.

> [!WARNING]
> Check the exact import of the extension in the installed `fastmcp-tasks` before step 2. The research could not verify the package version that matches FastMCP 4.2.7, nor the class name `TasksExtension`.

- [ ] **2. Register the extension.** Apply the `server.py` diff. Use the in-memory backend (the default).
    - *Done when* `server/discover` of a 2026-07-28 client lists `io.modelcontextprotocol/tasks`.
- [ ] **3. Add the wait helper.** Create `job_waiting.py`. Each long tool starts the job, builds its `JobReport`, and returns `await finished_in_task(ctx, started, read_job)`.
    - *Done when* a call without a task returns at once with `is_finished=False`, and a call as a task returns the finished report.
- [ ] **4. Mark the long tools.** Register `build_index`, `create_testset`, `create_experiment` and `rescore_experiment` with `task=TaskConfig(mode="optional")`.
    - *Done when* `tools/list` shows these four tools as task-capable.

> [!WARNING]
> Keep every tool idempotent on retry. The in-memory backend loses a task on restart, so the client may call again; the job id in the first progress message lets the agent read it with `get_job` instead.

### Unit 19 — `feat(mcp): expose the main workflows as skills`

- [ ] **5. Write the four skills.** Create one folder per skill under `ragson_agent/mcp/skills/`, each with a `SKILL.md`. The frontmatter has `name` (equal to the folder name) and `description` only. Each skill names the new tools and the UI screen of each result.
    - *Done when* every `name` matches `^[a-z0-9]+(-[a-z0-9]+)*$` and is at most 64 characters.
- [ ] **6. Serve the skills.** Register `SkillsDirectoryProvider(SKILLS_DIRECTORY)`. Check that the wheel holds the Markdown files.
    - *Done when* `skills/list` from a 2026-07-28 client returns four skills, and `docker compose --profile app up mcp` serves them too.
- [ ] **7. Remove the prompt and the resource.** Delete `guidance.py` and its registration. Shorten `INSTRUCTIONS` to the entry point and the skill names.
    - *Done when* `prompts/list` and `resources/templates/list` hold no Ragson prompt or status resource.

> [!WARNING]
> Keep `INSTRUCTIONS` for clients without skills (Cursor, Claude Desktop). It names `get_status` as the entry point and lists the four skill names.

### Unit 20 — `fix(mcp): record clients on revision 2026-07-28`

- [ ] **8. Read the client info per request.** `ClientActivityMiddleware` reads the client name and version from `session.client_params.client_info` and, when that is empty, from the request `_meta` key `io.modelcontextprotocol/clientInfo`. A request with neither records nothing.
    - *Done when* a FastMCP `Client(url)` on the modern revision shows as Active on the MCP screen.

## Changes

> [!NOTE]
> Snippets are orientative. The `server.py` diff applies on top of module 06.

### `apps/agent-interface/src/ragson_agent/mcp/server.py`

```diff
--- a/apps/agent-interface/src/ragson_agent/mcp/server.py
+++ b/apps/agent-interface/src/ragson_agent/mcp/server.py
@@ -1,8 +1,10 @@
 import sys
+from pathlib import Path
 
 import httpx
 from fastmcp import FastMCP
+from fastmcp.skills.provider import SkillsDirectoryProvider
+from fastmcp_tasks import TasksExtension
 
 from ragson_agent.mcp.client_activity import ClientActivity, ClientActivityMiddleware
-from ragson_agent.mcp.guidance import register_guidance
 from ragson_agent.mcp.services import ServicesLifespan
@@ -22,1 +24,2 @@
 SERVER_NAME = "ragson"
+SKILLS_DIRECTORY = Path(__file__).parent / "skills"
@@ -40,2 +43,4 @@ def build_server
     mcp.add_middleware(ClientActivityMiddleware(activity))
+    mcp.add_extension(TasksExtension())
+    mcp.add_provider(SkillsDirectoryProvider(SKILLS_DIRECTORY))
     register_status_route(mcp, server_name=SERVER_NAME, settings=settings, activity=activity)
@@ -50,3 +55,2 @@ def build_server
     register_record_tools(mcp)
-    register_guidance(mcp)
     return mcp
```

> [!DECISION]
> Skills are Markdown files in the package, served by `SkillsDirectoryProvider`. A skill edit is a text edit with no Python change, and FastMCP binds `skills/list` only for 2026-07-28 clients; older clients still read the `skill://` resources.

### `apps/agent-interface/src/ragson_agent/mcp/job_waiting.py` (new)

```diff
--- /dev/null
+++ b/apps/agent-interface/src/ragson_agent/mcp/job_waiting.py
@@ -0,0 +1,28 @@
+import asyncio
+from collections.abc import Awaitable, Callable
+from typing import Final
+
+from fastmcp import Context
+
+from ragson_agent.mcp.schemas.jobs import JobReport
+
+TASK_POLL_SECONDS: Final = 5.0
+
+
+async def finished_in_task(
+    ctx: Context,
+    started: JobReport,
+    read_job: Callable[[], Awaitable[JobReport]],
+) -> JobReport:
+    """In an MCP task, wait for the job and report its progress; else return it as started."""
+    if not ctx.is_background_task:
+        return started
+    report = started
+    while not report.is_finished:
+        await asyncio.sleep(TASK_POLL_SECONDS)
+        report = await read_job()
+        if report.progress is not None:
+            await ctx.report_progress(
+                report.progress.done, report.progress.total, report.progress.step
+            )
+    return report
```

> [!DECISION]
> `TaskConfig(mode="optional")` runs a non-task call in the request. `ctx.is_background_task` separates the two paths, so a client without tasks never waits hours for an experiment.

### `apps/agent-interface/src/ragson_agent/mcp/skills/compare-configurations/SKILL.md` (new)

```markdown
---
name: compare-configurations
description: Compare RAG configurations on one testset in Ragson, from a running app to a verdict. Use when the user wants to know which architecture, index or setting answers best.
---

# Compare configurations

1. Call `get_status`. If `setup_required` is true, give the user the console URL and stop.
2. Pick the knowledge base with `get_knowledge_base`. If none fits, follow the `build-knowledge-base` skill.
3. Check that each contender has a ready index in `get_knowledge_base`. If not, call `build_index`.
4. Pick a testset with `get_testset(knowledge_base_id=...)`. If none can run, follow the `make-testset` skill.
5. Read the options with `get_catalog`. Change one thing per contender; use `sweep` for one numeric setting.
6. Tell the user the model call count of the plan before `create_experiment`. It spends money.
7. Read the result with the `read-experiment-result` skill. Give the user the UI URL.
```

## Contracts

| Skill | Tools it uses |
|---|---|
| `compare-configurations` | get_status, get_knowledge_base, build_index, get_testset, get_catalog, create_experiment, get_job, get_experiment |
| `build-knowledge-base` | get_status (inbox files), upload_documents, get_knowledge_base, read_knowledge_base_file, finish_draft, get_catalog (index options), preview_chunking, build_index, get_job |
| `make-testset` | get_knowledge_base, get_testset, create_testset, get_job, edit_testset |
| `read-experiment-result` | get_experiment, get_experiment_case, compare, rescore_experiment |
