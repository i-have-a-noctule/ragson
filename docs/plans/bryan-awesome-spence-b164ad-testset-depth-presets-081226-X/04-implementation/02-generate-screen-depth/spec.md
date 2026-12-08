# Generate screen depth cards

| | |
|---|---|
| **What changes** | The Generate testset screen asks for a depth (Quick, Balanced, Extensive) instead of a case count. |
| **Who notices** | The user who generates a testset with the agent. |
| **Files** | 1 new · 6 edited · 0 deleted |
| **Depends on** | [Server depth presets](../01-server-depth-presets/spec.md) |

## Today → Proposed

**Today.** The Cases field is a segmented control with 15, 30 and 60. The user sees no difference between the runs except the count.

**Proposed.** The Depth field shows three option cards. Each card says the count, the kinds of question and the cost. Balanced is selected by default, and the "How it was made" tab names the depth.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+15 −3` | Regenerated with `pnpm --filter web-frontend-ui generate:api`. |
| `apps/web-frontend-ui/src/features/testsets/model/testset-types.ts` | `EDIT` | `~+1` | Aliases `TestsetDepth` from the wire schema. |
| `apps/web-frontend-ui/src/features/testsets/model/generation-depths.ts` | `NEW` | `~+30` | `GENERATION_DEPTH_ORDER`, `GENERATION_DEPTHS` (title and meta), `DEFAULT_GENERATION_DEPTH`. |
| `apps/web-frontend-ui/src/features/testsets/model/generation-steps.ts` | `EDIT` | `~−3` | Removes `GENERATION_SIZES` and `DEFAULT_GENERATION_SIZE`. |
| `apps/web-frontend-ui/src/features/testsets/ui/TestsetGenerationPage.tsx` | `EDIT` | `+28 −16` | Replaces the Cases segmented control with the Depth option cards; sends `depth`. |
| `apps/web-frontend-ui/src/features/testsets/ui/NewTestsetPage.tsx` | `EDIT` | `~+1 −1` | The hint under the method cards names the depth. |
| `apps/web-frontend-ui/src/features/testsets/ui/TestsetGenerationBlock.tsx` | `EDIT` | `~+5 −1` | Shows "Depth: Balanced" when the summary has a depth. |

## What the user sees

```text
BEFORE                                   AFTER
# Cases                                  # Depth
┌────┬────┬────┐                         ┌──────────────────────────────────────────┐
│ 15 │ 30 │ 60 │                         │ ○ Quick                                  │
└────┴────┴────┘                         │   10 cases on facts, exact terms and     │
                                         │   paraphrases. One persona. Cheapest.    │
                                         ├──────────────────────────────────────────┤
                                         │ ● Balanced                               │
                                         │   30 cases. Adds multi-hop, comparative  │
                                         │   and abstract questions. 3 personas.    │
                                         ├──────────────────────────────────────────┤
                                         │ ○ Extensive                              │
                                         │   80 cases. Adds trust traps, 6 personas │
                                         │   and 5 styles. Slowest and most costly. │
                                         └──────────────────────────────────────────┘
Only a number to choose.                 One choice that says what the run covers.
```

## Steps

### Unit 3 — `feat(testsets): pick a depth preset on the generate screen`

- [x] **1. Regenerate the wire types.** Run `pnpm --filter web-frontend-ui generate:api` after Module 1.
    - *Done when* `schema.gen.ts` has `TestsetDepth` and `TestsetGenerationRequest.depth`, and has no request `case_count`.
- [x] **2. Alias the depth type.** Add `TestsetDepth` to `model/testset-types.ts`.
    - *Done when* `import type { TestsetDepth } from "../model/testset-types"` compiles.
- [x] **3. Add the depth copy.** Create `model/generation-depths.ts` (see Contracts), and remove the size constants from `generation-steps.ts`.
    - *Done when* no file imports `GENERATION_SIZES` or `DEFAULT_GENERATION_SIZE`.
- [x] **4. Show the depth cards.** Replace the Cases fieldset in `GenerationForm` with the Depth option cards, and send `depth` in the mutation body.
    - *Done when* the screen shows three cards with Balanced selected, and the POST body holds `"depth": "balanced"`.
- [x] **5. Update the New testset hint.** Write "Next you pick the language model and the depth: Quick, Balanced or Extensive."
    - *Done when* the hint under "Generate with an agent" shows the new text.

> [!WARNING]
> Add `depth: "balanced"` to the `TestsetGeneration` fixture in `generation-steps.test.ts`. The regenerated type makes the field required, so `tsc` fails without it.

### Unit 4 — `feat(testsets): show the depth in how it was made`

- [x] **6. Name the depth in the block.** In `TestsetGenerationBlock`, add "Depth: {title}." to the hint when `generation.depth` exists.
    - *Done when* a new generated testset shows "Depth: Quick", and an old one shows no depth sentence.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/testsets/model/generation-depths.ts` (new)

```ts
import type { TestsetDepth } from "./testset-types";

export const DEFAULT_GENERATION_DEPTH: TestsetDepth = "balanced";

export const GENERATION_DEPTH_ORDER = [
	"quick",
	"balanced",
	"extensive",
] as const satisfies readonly TestsetDepth[];

// Counts and scenarios mirror DEPTH_PROFILES in rag_server/agents/testset_generation/depth.py.
export const GENERATION_DEPTHS = {
	quick: {
		title: "Quick",
		meta: "10 cases on facts, exact terms and paraphrases, asked by one persona. The cheapest run.",
	},
	balanced: {
		title: "Balanced",
		meta: "30 cases. Adds multi-hop, comparative and abstract questions, asked by a new hire, a manager and an expert.",
	},
	extensive: {
		title: "Extensive",
		meta: "80 cases. Adds trust traps, six personas and five styles. The slowest and most expensive run.",
	},
} as const satisfies Record<TestsetDepth, { title: string; meta: string }>;
```

> [!DECISION]
> The copy is a mirrored constant with one comment, not a new endpoint. Three static presets do not justify an API call.

### `apps/web-frontend-ui/src/features/testsets/ui/TestsetGenerationPage.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/testsets/ui/TestsetGenerationPage.tsx
+++ b/apps/web-frontend-ui/src/features/testsets/ui/TestsetGenerationPage.tsx
@@ -1,3 +1,3 @@
 import { useNavigate } from "@tanstack/react-router";
-import { Hash, Layers, Sparkles, Tag } from "lucide-react";
+import { Check, Gauge, Layers, Sparkles, Tag } from "lucide-react";
 import { type SyntheticEvent, useState } from "react";
@@ -18,4 +18,5 @@
 import {
-	DEFAULT_GENERATION_SIZE,
-	GENERATION_SIZES,
-} from "../model/generation-steps";
+	DEFAULT_GENERATION_DEPTH,
+	GENERATION_DEPTH_ORDER,
+	GENERATION_DEPTHS,
+} from "../model/generation-depths";
@@ -22,2 +23,3 @@
 import { TESTSET_NAME_MAXIMUM_LENGTH } from "../model/new-testset";
+import type { TestsetDepth } from "../model/testset-types";
 import { GenerationProgress } from "./GenerationProgress";
@@ -45,1 +47,2 @@ function GenerationForm
-	const [caseCount, setCaseCount] = useState<number>(DEFAULT_GENERATION_SIZE);
+	const [depth, setDepth] =
+		useState<TestsetDepth>(DEFAULT_GENERATION_DEPTH);
@@ -65,1 +68,1 @@ function GenerationForm
-				case_count: caseCount,
+				depth,
@@ -128,21 +131,30 @@ function GenerationForm
 			<fieldset className="field">
 				<legend className="field-label">
-					<Hash className="field-label-icon" aria-hidden="true" />
-					Cases
+					<Gauge className="field-label-icon" aria-hidden="true" />
+					Depth
 				</legend>
-				<div className="segmented">
-					{GENERATION_SIZES.map((size) => (
-						<label key={size}>
+				<div className="options">
+					{GENERATION_DEPTH_ORDER.map((choice) => (
+						<label key={choice} className="option">
 							<input
 								type="radio"
-								name="generation_size"
-								value={size}
-								checked={caseCount === size}
+								name="generation-depth"
+								value={choice}
+								checked={depth === choice}
 								disabled={isStarting}
-								onChange={() => setCaseCount(size)}
+								onChange={() => setDepth(choice)}
 							/>
-							{size}
+							<span className="option-box" aria-hidden="true">
+								<Check />
+							</span>
+							<span className="option-text">
+								<span className="option-title">
+									{GENERATION_DEPTHS[choice].title}
+								</span>
+								<span className="option-meta">
+									{GENERATION_DEPTHS[choice].meta}
+								</span>
+							</span>
 						</label>
 					))}
 				</div>
 			</fieldset>
```

> [!DECISION]
> The cards copy the `.options` markup of the method cards on New testset. They are controls (earned container role 2), and the selected card uses `--elevation-selected`. The screen stays a level 2 screen, and no button changes.

### `apps/web-frontend-ui/src/features/testsets/ui/TestsetGenerationBlock.tsx`

Import `GENERATION_DEPTHS`. After the cost sentence in the hint, render `{generation.depth && ` Depth: ${GENERATION_DEPTHS[generation.depth].title}.`}`. The `depth` value is `null` for testsets generated before this change.

## Contracts

```ts
// model/testset-types.ts
export type TestsetDepth = Schemas["TestsetDepth"]; // "quick" | "balanced" | "extensive"

// POST /testsets/generations body (TestsetGenerationRequest)
{ knowledge_base_id: string; depth?: TestsetDepth; name?: string | null; language_model?: ProviderSelection | null }
```
