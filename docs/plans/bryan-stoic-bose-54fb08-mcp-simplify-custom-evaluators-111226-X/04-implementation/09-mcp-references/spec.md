# Web and site: new MCP tool names

| | |
|---|---|
| **What changes** | The MCP screen and the landing page name the new tools and the skills. |
| **Who notices** | The user, on the MCP screen (What to ask tab) and on the public site. |
| **Files** | 0 new · 3 edited · 0 deleted |
| **Depends on** | [MCP: tool consolidation](../06-mcp-tool-consolidation/spec.md), [MCP: tasks and skills](../07-mcp-tasks-and-skills/spec.md) |

## Today → Proposed

**Today.** The example prompts of the MCP screen name old tools (`create_parameter_sweep`, `get_duel`, `get_role_defaults`, `list_local_models`). The site demo chat names `create_knowledge_base_draft` and `publish_knowledge_base_draft`.

**Proposed.** Each example names the new tools. The "Models" example group changes to an "Evaluators" group, because MCP no longer manages models. The What to ask tab says that Claude Code shows the four skills as `/ragson:<skill>`.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/mcp/model/example-prompts.ts` | `EDIT` | `~+20 −18` | New tool names, an Evaluators group, one skills line. |
| `apps/web-frontend-ui/src/features/mcp/ui/McpExamplesTab.tsx` | `EDIT` | `~+6 −0` | A line that names the four skills. |
| `apps/site/src/scripts/landing.js` | `EDIT` | `~+5 −5` | The demo chat names `upload_documents`, `finish_draft`, `build_index`, `create_testset`, `create_experiment`. |

## Steps

### Unit 22 — `chore(mcp): name the new tools in the console and the site`

- [ ] **1. Rename the example tools.** Replace each old name in `example-prompts.ts` with its new tool from the module 06 table. Replace the Models group with an Evaluators group (`get_catalog`, `save_evaluator`, `create_experiment`).
    - *Done when* every `tools` entry of the examples names one of the 20 tools.
- [ ] **2. Name the skills.** The What to ask tab adds one line under its heading: the four skill names and the client that shows them.
    - *Done when* the line shows on the What to ask tab of the MCP screen.
- [ ] **3. Rename the site demo.** Replace the tool names in the demo chat of `landing.js`.
    - *Done when* `pnpm --filter site build` passes and the demo plays.

> [!WARNING]
> The list `RAGSON_TOOL_NAMES` in `example-prompts.test.ts` holds the 66 old names. Replace it with the 20 new names in this unit, or `pnpm test` fails.

### UI checks

| Item | Rule | Role, rung or level |
|---|---|---|
| Skills line | Earned containers | No frame: one line of text with `AgentIcon`. |
| Tool names | Predictability | The same names as the Tools tab, which reads them live from `/status`. |
