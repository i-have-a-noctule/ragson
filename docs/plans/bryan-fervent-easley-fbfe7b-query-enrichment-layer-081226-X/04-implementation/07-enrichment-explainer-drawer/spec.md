# Enrichment explainer drawer

| | |
|---|---|
| **What changes** | One drawer, **Query enrichment**, explains every technique with an animated diagram, the same player as the architecture diagrams. |
| **Who notices** | Users who build an experiment. |
| **Files** | 9 new · 6 edited · 0 deleted |
| **Depends on** | [Contender Query column](../06-contender-query-column/spec.md) |

## Today → Proposed

**Today.** Each architecture has an animated "How it works" diagram on the Architectures screen. Nothing explains a query technique.

**Proposed.** The info button of a toggle opens a wide `SideDrawer` on that technique. A segmented control in the drawer switches between the five techniques. Each technique plays its own scene, then shows "Good for" and "Watch out for". The footer turns the technique on for the contender that opened the drawer.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/strategies/ui/ExplainerPlayer.tsx` | `NEW` | `~+170` | The player, moved out of `ArchitectureExplainer`: it takes a scene, not a catalog. |
| `apps/web-frontend-ui/src/features/strategies/ui/ArchitectureExplainer.tsx` | `EDIT` | `~+15 −160` | Renders `ExplainerPlayer` with the scene of its architecture. |
| `apps/web-frontend-ui/src/features/strategies/model/enrichment-explainer-sample.ts` | `NEW` | `~+90` | Sample data from CER-96: the folders, the questions, the rewrites, the sub-questions, the terms, the hypothetical answer. |
| `apps/web-frontend-ui/src/features/strategies/ui/explainer-scene-routing.ts` | `NEW` | `~+150` | The question goes to the decision model; folder cards light up by probability; a cut line drops the others. |
| `apps/web-frontend-ui/src/features/strategies/ui/explainer-scene-rewriting.ts` | `NEW` | `~+110` | "Can I get anything back if I stop early?" types out as "Refund eligibility for early subscription cancellation". |
| `apps/web-frontend-ui/src/features/strategies/ui/explainer-scene-decomposition.ts` | `NEW` | `~+150` | One question splits in two beams; two searches; rank fusion joins the two shelves. |
| `apps/web-frontend-ui/src/features/strategies/ui/explainer-scene-expansion.ts` | `NEW` | `~+120` | "parental leave" grows terms (maternity, paternity, family leave) that join one search. |
| `apps/web-frontend-ui/src/features/strategies/ui/explainer-scene-hypothetical-answer.ts` | `NEW` | `~+120` | The model writes a short answer; its embedding lands near the real passage. |
| `apps/web-frontend-ui/src/features/strategies/ui/enrichment-scenes.ts` | `NEW` | `~+25` | `ENRICHMENT_SCENES: Record<EnrichmentTechnique, { scene, approach }>`. |
| `apps/web-frontend-ui/src/features/strategies/ui/QueryEnrichmentExplainer.tsx` | `NEW` | `+59 −0` | The drawer. |
| `apps/web-frontend-ui/src/features/strategies/model/query-enrichment.ts` | `EDIT` | `~+40 −0` | `goodFor` and `watchOutFor` lines in `ENRICHMENT_COPY`. |
| `apps/web-frontend-ui/src/features/strategies/index.ts` | `EDIT` | `~+2 −0` | Export `QueryEnrichmentExplainer`. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentForm.tsx` | `EDIT` | `~+18 −0` | The drawer as a sibling; the "How query enrichment works" link in the Contenders heading. |
| `DESIGN.md` | `EDIT` | `~+1 −1` | Add the drawer to the Experiments row of the navigation map. |
| `apps/web-frontend-ui/project-architecture.md` | `EDIT` | `~+2 −1` | Name the Query column and the drawer in the Experiments section paragraph. |

## What the user sees

```text
┌ Query enrichment ─────────────────────────────────────────────────────── ✕ ┐
│ Change the question before search. Each contender turns techniques on.     │
│                                                                            │
│ [ Route | Rewrite | Decompose | Expand | Hypothetical answer ]             │
│                                                                            │
│ ┌ canvas ───────────────────────────────────────────────────────────────┐ │
│ │  Step 2 of 4 · The decision model reads the question                  │ │
│ │  "How long does the refund take?"  ──►  ◆ DECISION                    │ │
│ │       policies 0.91 ███████▉   products 0.34 ███   research 0.05 ▏     │ │
│ │  ─────────────── minimum probability 0.5 ──────────────────           │ │
│ │  ◀  ❚❚ Pause  ▶            ● ● ○ ○                                    │ │
│ └───────────────────────────────────────────────────────────────────────┘ │
│ Good for                          Watch out for                           │
│ Large bundles with clear folders  A wrong folder hides the answer         │
│                                                                            │
│                                   [ Close ]  [ ✓ Turn on for contender 2 ] │
└────────────────────────────────────────────────────────────────────────────┘
```

## Steps

### Unit 11 — `refactor(web): play explainer scenes outside the architecture catalog`

- [ ] **36. Extract the player.** Move the playback, the caption, the controls and the step dots into `ExplainerPlayer`. Its props are `{ scene, approach, title, sceneKey }`.
    - *Done when* the Architectures "How it works" tab plays every scene as before.

### Unit 12 — `feat(web): explain the query enrichment techniques`

- [ ] **37. Add the sample data and the copy.** Write `enrichment-explainer-sample.ts` with the CER-96 examples. Add `goodFor` and `watchOutFor` to `ENRICHMENT_COPY`.
    - *Done when* every technique has a sample and two lists of copy.
- [ ] **38. Draw the five scenes.** Write one scene per technique with the drawing kit of `explainer-drawing.ts`. Each scene calls `timeline.step` three to five times.
    - *Done when* each scene plays to its end and seeks back without visual errors.
- [ ] **39. Add the drawer.** Write `QueryEnrichmentExplainer` as in Changes, and export it.
    - *Done when* the info button of a toggle opens the drawer on that technique.
- [ ] **40. Open it from the form.** Render the drawer once, as a sibling, in `ExperimentForm`. Add the `text` link "How query enrichment works" to the Contenders heading.
    - *Done when* "Turn on" enables the technique on the contender that opened the drawer and closes the drawer.
- [ ] **41. Update the navigation map.** Add "Query enrichment techniques (from a toggle in the Query column)" to the Experiments row of `DESIGN.md` section 6, and the matching sentence to `project-architecture.md`.
    - *Done when* both documents name the drawer as a level 3 overlay of New experiment.

> [!WARNING]
> Do not open another overlay from this drawer. The segmented control is part of the drawer's own control, so it switches content in place.

> [!WARNING]
> Draw folder names, queries and terms with `wrapWords` or `clipText` from `explainer-text.ts`. A long sample string otherwise overflows the 960 × 460 view box.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/strategies/ui/QueryEnrichmentExplainer.tsx` (new)

```diff
--- /dev/null
+++ b/apps/web-frontend-ui/src/features/strategies/ui/QueryEnrichmentExplainer.tsx
@@ -0,0 +1,59 @@
+import { Check } from "lucide-react";
+import { useState } from "react";
+import { Button } from "@/shared/ui/button";
+import { SideDrawer } from "@/shared/ui/SideDrawer";
+import {
+	ENRICHMENT_COPY,
+	ENRICHMENT_ORDER,
+	type EnrichmentTechnique,
+} from "../model/query-enrichment";
+import { ENRICHMENT_SCENES } from "./enrichment-scenes";
+import { ExplainerPlayer } from "./ExplainerPlayer";
+
+interface QueryEnrichmentExplainerProps {
+	technique: EnrichmentTechnique | null;
+	turnOnLabel: string | null;
+	onClose: () => void;
+	onTurnOn: ((technique: EnrichmentTechnique) => void) | null;
+}
+
+export function QueryEnrichmentExplainer({
+	technique,
+	turnOnLabel,
+	onClose,
+	onTurnOn,
+}: QueryEnrichmentExplainerProps) {
+	const [shownTechnique, setShownTechnique] = useState(technique ?? ENRICHMENT_ORDER[0]);
+	// Follow the toggle that opened the drawer; keep the last one while the drawer closes.
+	if (technique && technique !== shownTechnique) setShownTechnique(technique);
+	const copy = ENRICHMENT_COPY[shownTechnique];
+	const scene = ENRICHMENT_SCENES[shownTechnique];
+	return (
+		<SideDrawer
+			isOpen={technique !== null}
+			isWide
+			title="Query enrichment"
+			description="Change the question before search. Each contender turns techniques on."
+			onClose={onClose}
+		>
+			<TechniqueSwitch value={shownTechnique} onChange={setShownTechnique} />
+			<ExplainerPlayer
+				key={shownTechnique}
+				sceneKey={shownTechnique}
+				scene={scene.scene}
+				approach={scene.approach}
+				title={copy.label}
+			/>
+			<ExplainerColumns goodFor={copy.goodFor} watchOutFor={copy.watchOutFor} />
+			<div className="drawer-actions">
+				<Button variant="quiet" onClick={onClose}>Close</Button>
+				{onTurnOn && turnOnLabel ? (
+					<Button variant="primary" onClick={() => onTurnOn(shownTechnique)}>
+						<Check aria-hidden="true" />
+						{turnOnLabel}
+					</Button>
+				) : null}
+			</div>
+		</SideDrawer>
+	);
+}
```

`TechniqueSwitch` reuses the segmented control markup of the architecture switch (`aria-pressed` buttons). `ExplainerColumns` reuses `.explainer-columns` from the chunker explainer.

> [!DECISION]
> Keep the drawer in `features/strategies`. The enrichment catalog comes from the `/rag` router, which that feature owns, and `experiments` already imports `strategies`.

UI checks:
- **Earned containers.** The drawer is a floating layer (role 1). The scene canvas is a data canvas (role 4). The segmented control is a control (role 2). The copy columns have no frame.
- **Button ladder.** "Turn on for contender N" is the `primary` of the drawer footer; Close is `quiet`. "How query enrichment works" is a `text` link with the `Play` icon first. The info buttons are `IconButton`s.
- **Navigation levels.** The drawer is level 3. It opens from New experiment (level 2) and opens nothing.
