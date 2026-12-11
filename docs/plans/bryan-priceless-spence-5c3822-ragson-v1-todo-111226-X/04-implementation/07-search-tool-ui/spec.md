# Search tool delivery in New experiment (CER-92)

| | |
|---|---|
| **What changes** | The Answer stage of a contender shows "Context" (Inject passages or Search tool), and "Max searches" in tool mode. |
| **Who notices** | The user who builds an experiment. |
| **Files** | 0 new · 6 edited · 0 deleted |
| **Depends on** | [Search tool delivery](../06-search-tool-delivery/spec.md) |

## Today → Proposed

**Today.** The Answer stage shows top_k, answer style and temperature.

**Proposed.** "Context" is a `CompactChoiceSetting` from the catalog. "Max searches" shows only when its `shown_when` holds. A model without tool calling shows the reason on the model picker in tool mode.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/strategies/model/pipeline-stages.ts` | `EDIT` | `~+12` | `visibleParameters(specs, values)` drops specs whose `shown_when` fails. |
| `apps/web-frontend-ui/src/features/strategies/model/pipeline-stages.test.ts` | `EDIT` | `~+25` | Tests for `visibleParameters`. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-pipeline.ts` | `EDIT` | `~+6 −2` | `contenderColumns` filters with `visibleParameters`. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-draft.ts` | `EDIT` | `~+10` | `changedSettingCount` ignores hidden parameters; `toolCallingProblem(draft, models)`. |
| `apps/web-frontend-ui/src/features/experiments/model/run-readiness.ts` | `EDIT` | `~+10` | A tool-mode contender with a non-tool model blocks Start. |
| `apps/web-frontend-ui/src/features/experiments/ui/ContenderRow.tsx` | `EDIT` | `~+8` | Pass the problem to the language model `CompactField` as its error. |

## What the user sees

```text
BEFORE                               AFTER
Answer                               Answer
  Passages (top_k)   [- 5 +]           Context        [Search tool ▾]  (violet: changed)
  Answer style       [Single ▾]        Max searches   [- 3 +]
  Temperature        [- 0 +]           Passages (top_k) [- 5 +]
  Language model     [gpt-4.1 ▾]       Language model [llama-3 ▾]
                                         ⚠ llama-3 can not call tools
```

## Steps

### Unit 11 — `feat(experiments): choose the context delivery per contender`

- [ ] **1. Add `visibleParameters`.** Read `shown_when` from each spec. Compare it with the contender value or the default.
    - *Done when* the test hides `max_searches` for "inject" and shows it for "search_tool".
- [ ] **2. Filter the columns and the changed count.** A hidden parameter with a changed value does not count and is not sent.
    - *Done when* switching back to Inject removes "Max searches" from the request body.
- [ ] **3. Show the tool calling problem.** Use `supports_tool_calling === false` from the model catalog. `missingSetupReasons` lists it.
    - *Done when* Start is disabled and the field shows the reason.

## UI checks

| Check | Answer |
|---|---|
| Earned containers | Only `CompactSetting` controls. No new frame. |
| Button ladder | No new button. |
| Navigation level | No new screen or overlay. |
| Predictability | "Context" and "Max searches" come from the catalog titles. `contenderName` adds "Search tool" like any other changed choice. |

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/strategies/model/pipeline-stages.ts`

```ts
export function visibleParameters(
	specs: readonly ParameterSpec[],
	values: Readonly<Record<string, ParameterValue>>,
): ParameterSpec[] {
	return specs.filter((spec) => {
		const condition = spec.shown_when;
		if (!condition) return true;
		const owner = specs.find((candidate) => candidate.name === condition.parameter);
		return (values[condition.parameter] ?? owner?.default) === condition.equals;
	});
}
```
