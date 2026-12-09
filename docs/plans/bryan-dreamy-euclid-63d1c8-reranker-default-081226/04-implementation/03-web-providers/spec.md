# Web providers

| | |
|---|---|
| **What changes** | The Rerank role lists only rerank connections, and a contender shows its reranker choice under the rerank stage. |
| **Who notices** | Users of the Models screen and of New experiment. |
| **Files** | 0 new · 2 edited · 0 deleted |
| **Depends on** | [Server providers](../02-server-providers/spec.md) |

## Today → Proposed

**Today.** Any LLM connection appears for the Rerank role, and an empty default reads "LLM reorders passages". A contender cannot choose how to rerank.

**Proposed.** The Rerank role lists only connections with the `rerank` capability. A contender of Hybrid + rerank has a Reranker setting (Model or Decision) under its rerank stage.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/providers/model/provider-roles.ts` | `EDIT` | `+1 −8` | Remove the LLM path from `connectionsForRole`, `CAPABILITY_ROLES.llm` and `ROLE_FALLBACK_LABELS.rerank`. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-pipeline.ts` | `EDIT` | `~+2 −0` | Put the `reranker` parameter under the rerank stage. |

## What the user sees

```text
BEFORE                                  AFTER
Rerank stage                            Rerank stage
┌────────────────────────────┐          ┌────────────────────────────┐
│ Candidates to rerank [20]  │          │ Reranker [Model ▾]         │
└────────────────────────────┘          │ Candidates to rerank [20]  │
                                        └────────────────────────────┘
No choice of reranker                   Model or Decision, per contender
```

## Steps

### Unit 5 — `feat(web): show rerank models and the reranker choice`

- [ ] **13. Offer only rerank connections for the Rerank role.** Remove `"rerank"` from `CAPABILITY_ROLES.llm`. Remove the LLM condition in `connectionsForRole` and in `describeConnectionForRole`. Remove the rerank entry of `ROLE_FALLBACK_LABELS`.
    - *Done when* the Rerank tab of Models lists Local and the hosted rerank connections only.
- [ ] **14. Show the reranker choice under the rerank stage of a contender.** Map the `reranker` parameter to the rerank stage in `contender-pipeline.ts`. The parameter renders through `CompactField` as an enum choice.
    - *Done when* New experiment shows the Reranker setting under the rerank stage, and a changed value gets the violet frame.

> [!NOTE]
> UI checks: no new frame, no new button, no new screen, drawer or dialog. The setting uses the existing `CompactSetting` control.

## Changes

### `apps/web-frontend-ui/src/features/providers/model/provider-roles.ts`

```diff
--- a/apps/web-frontend-ui/src/features/providers/model/provider-roles.ts
+++ b/apps/web-frontend-ui/src/features/providers/model/provider-roles.ts
@@ -41,1 +41,1 @@ CAPABILITY_ROLES
-	llm: ["llm", "judge_llm", "rerank"],
+	llm: ["llm", "judge_llm"],
@@ -55,9 +55,7 @@ connectionsForRole
-// Any LLM connection can rerank, as an LLM listwise reranker.
 	...
-			(role === "rerank" && connection.enabled_capabilities.includes("llm")),
@@ -80,1 +78,0 @@ ROLE_FALLBACK_LABELS
-	rerank: "LLM reorders passages",
```
