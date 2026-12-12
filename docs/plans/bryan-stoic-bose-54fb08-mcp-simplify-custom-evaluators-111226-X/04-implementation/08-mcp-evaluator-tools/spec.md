# MCP: custom evaluator tools

| | |
|---|---|
| **What changes** | An agent can list, write, delete and use custom evaluators. |
| **Who notices** | The agents. The MCP server has 20 tools after this module. |
| **Files** | 3 new · 5 edited · 0 deleted |
| **Depends on** | [Server: evaluators in experiments](../03-server-experiment-evaluators/spec.md), [MCP: tool consolidation](../06-mcp-tool-consolidation/spec.md), [MCP: tasks and skills](../07-mcp-tasks-and-skills/spec.md) |

## Today → Proposed

**Today.** The MCP server does not know evaluators.

**Proposed.** `save_evaluator` creates or updates a saved evaluator. `get_catalog(sections=["evaluators"])` lists the built-in and saved evaluators and the placeholder names. `delete(kind="evaluators")` deletes saved ones. `create_experiment` and `rescore_experiment` take `evaluator_ids`.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/agent-interface/src/ragson_agent/mcp/tools/evaluators.py` | `NEW` | `+44` | `save_evaluator` and its registration. |
| `apps/agent-interface/src/ragson_agent/mcp/schemas/evaluators.py` | `NEW` | `~+45` | `EvaluatorInput`, `EvaluatorReport`, `EvaluatorCatalog`. |
| `apps/agent-interface/src/ragson_agent/mcp/evaluator_choices.py` | `NEW` | `~+30` | `evaluator_choices(api, ids)`: ids to `{source, evaluator_id}` through `GET /evaluators`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/catalog.py` | `EDIT` | `~+10 −1` | The `evaluators` section. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/records.py` | `EDIT` | `~+2 −1` | The `evaluators` kind. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/experiments.py` | `EDIT` | `~+12 −2` | `evaluator_ids` on create and rescore. |
| `apps/agent-interface/src/ragson_agent/mcp/server.py` | `EDIT` | `~+2 −0` | Registers the evaluator tools. |
| `apps/agent-interface/src/ragson_agent/mcp/skills/compare-configurations/SKILL.md` | `EDIT` | `~+3 −0` | One step about evaluators. |

## Steps

### Unit 21 — `feat(mcp): manage and use custom evaluators`

- [ ] **1. Add the catalog section.** `get_catalog` adds `evaluators`: the variable names with their descriptions, then every evaluator with its id, source, name, criteria and version.
    - *Done when* `get_catalog(sections=["evaluators"])` lists the four built-ins.
- [ ] **2. Add `save_evaluator`.** Without `evaluator_id` it posts to `/evaluators`; with one it puts to `/evaluators/{id}`. A 422 for an unknown placeholder becomes a tool error that lists the valid names.
    - *Done when* `save_evaluator` with `{{questoin}}` returns a tool error that names `question`.
- [ ] **3. Delete evaluators.** Add `"evaluators"` to `RecordKind` and to `BATCH_DELETES`.
    - *Done when* `delete(kind="evaluators", ids=["concise"])` reports the built-in as a failure with its reason.
- [ ] **4. Use evaluators in experiments.** `create_experiment` and `rescore_experiment` take `evaluator_ids: list[str] | None`. `evaluator_choices` maps each id to its source; an unknown id is a tool error.
    - *Done when* `rescore_experiment(evaluator_ids=[])` removes every evaluator, and `None` keeps the stored ones.
- [ ] **5. Name evaluators in the skill.** Add one step to `compare-configurations`: offer evaluators from `get_catalog` when the user names a rule that Correct does not measure.
    - *Done when* the skill names `save_evaluator` and `evaluator_ids`.

> [!WARNING]
> Count each evaluator in the call estimate that the skill tells the user before `create_experiment`: one decision call per evaluator per answer.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/agent-interface/src/ragson_agent/mcp/tools/evaluators.py` (new)

```diff
--- /dev/null
+++ b/apps/agent-interface/src/ragson_agent/mcp/tools/evaluators.py
@@ -0,0 +1,44 @@
+from typing import Annotated
+
+from fastmcp import Context, FastMCP
+from pydantic import Field
+
+from ragson_agent.mcp.annotations import CHANGES
+from ragson_agent.mcp.schemas.evaluators import EvaluatorInput, EvaluatorReport
+from ragson_agent.mcp.services import services_of
+from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors
+
+
+async def save_evaluator(
+    ctx: Context,
+    evaluator: EvaluatorInput,
+    evaluator_id: Annotated[
+        str | None, Field(description="Omit to create; pass a saved id (evl_...) to update.")
+    ] = None,
+) -> EvaluatorReport:
+    """Create or update a custom evaluator that scores every answer of an experiment.
+
+    The instruction can hold {{question}}, {{answer}}, {{passages}}, {{expected_answer}},
+    {{category}} and {{expected_sources}}. The decision model returns the probability that
+    the pass criterion holds. Built-in evaluators can not be changed."""
+    services = services_of(ctx)
+    body = evaluator.model_dump()
+    with api_errors_to_tool_errors():
+        if evaluator_id is None:
+            payload = await services.api.post("/evaluators", json=body)
+        else:
+            payload = await services.api.put(f"/evaluators/{evaluator_id}", json=body)
+    report = EvaluatorReport.model_validate(payload)
+    return report.model_copy(
+        update={
+            "ui_url": services.urls.evaluator(report.evaluator_id),
+            "next_step": (
+                "Pass its id in evaluator_ids of create_experiment, "
+                "or of rescore_experiment for a finished experiment."
+            ),
+        }
+    )
+
+
+def register_evaluator_tools(mcp: FastMCP) -> None:
+    mcp.tool(save_evaluator, annotations=CHANGES)
```

> [!DECISION]
> One `save_evaluator` covers create and update, and the generic `delete` covers removal. Full CRUD costs one tool, not four.

> [!NOTE]
> Add `evaluator(evaluator_id)` to `ui_urls` (`/prompts/evaluators/<id>`).

## Contracts

```python
# schemas/evaluators.py
class EvaluatorInput(BaseModel):
    name: str
    description: str = ""
    instruction: str
    pass_criterion: str
    fail_criterion: str

class EvaluatorReport(ApiPayload):
    evaluator_id: str
    source: Literal["built_in", "saved"]
    name: str
    version: str
    ui_url: str = ""
    next_step: str = ""
```
