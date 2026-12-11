# Stage audit for the MCP agent (CER-110)

| | |
|---|---|
| **What changes** | The MCP server gets `get_run_audit`, and `ask_question` returns the stages. |
| **Who notices** | A coding agent connected to the MCP server. |
| **Files** | 1 new · 5 edited · 0 deleted |
| **Depends on** | [Stage audit capture](../03-stage-audit-capture/spec.md) |

## Today → Proposed

**Today.** `get_experiment_case` returns the final passages and the stage times. `ResultView` drops `trace` and `enrichment`. No tool shows the stages.

**Proposed.** `get_run_audit(experiment_id, case_id, contender)` returns the stages of one run. `contender` is the contender name or id. `ask_question` returns the same `stages` list.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/agent-interface/src/ragson_agent/mcp/schemas/audit.py` | `NEW` | `+50` | `AuditStageView`, `RunAuditView`: compact text per passage. |
| `apps/agent-interface/src/ragson_agent/api_client.py` | `EDIT` | `~+8` | `RagsonApi.run_audit(...)`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/experiments.py` | `EDIT` | `~+30` | The `get_run_audit` tool and its registration. |
| `apps/agent-interface/src/ragson_agent/mcp/experiment_views.py` | `EDIT` | `~+10` | `contender_id_of(experiment, contender)`: name or id to id. |
| `apps/agent-interface/src/ragson_agent/mcp/schemas/query.py` | `EDIT` | `~+3` | `stages: list[AuditStageView]`. |
| `apps/agent-interface/src/ragson_agent/mcp/tools/query.py` | `EDIT` | `~+3` | Map `result.audit` to `stages`. |

## Steps

### Unit 7 — `feat(agent-interface): expose the run audit to agents`

- [ ] **1. Add the views.** Each passage is one line: rank, previous rank, path, score, kept or the drop reason, then 200 characters of text.
    - *Done when* the view of a sample audit is under 8 KB for 20 candidates.
- [ ] **2. Add the client call and the tool.** Resolve the contender by name first, then by id. Return an error that lists the contender names when no contender matches.
    - *Done when* the tool returns the stages of a finished run in a local MCP call.
- [ ] **3. Return the stages from `ask_question`.**
    - *Done when* `ask_question` shows the `query`, `retrieve` and `answer` stages.

> [!DECISION]
> The tool description says when to use it: "Use after get_experiment_case to see why one contender answered wrong."

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/agent-interface/src/ragson_agent/mcp/tools/experiments.py`

```python
async def get_run_audit(experiment_id: str, case_id: str, contender: str) -> RunAuditView:
    """Shows each pipeline stage of one answer: the search queries, the candidates
    with their ranks and scores, what each step dropped, the prompt sent to the
    answer model and the answer. Use it after get_experiment_case to find the
    stage where a contender lost the right passage."""
    experiment = await api.experiment(experiment_id)
    contender_id = contender_id_of(experiment, contender)
    audit = await api.run_audit(experiment_id, case_id, contender_id)
    return RunAuditView.of(audit)
```
