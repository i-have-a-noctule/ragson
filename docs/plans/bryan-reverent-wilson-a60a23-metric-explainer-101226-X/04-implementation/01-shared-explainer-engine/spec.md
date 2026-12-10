# Shared explainer engine

| | |
|---|---|
| **What changes** | The animation engine of the explainers moves to `shared`, and the player accepts its meta text and legend. |
| **Who notices** | Nobody (internal). The architecture and enrichment explainers look the same. |
| **Files** | 0 new · ~16 edited (moves) · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `ExplainerPlayer`, `ExplainerTimeline` and the drawing primitives live in `features/strategies`. The player hardcodes the "Noctule Corp sample" text and one legend.

**Proposed.** The engine lives in `shared/ui/explainer/` and `shared/lib/`. The player takes optional `meta` and `legend` props, so `experiments` can reuse it.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `src/features/strategies/ui/ExplainerPlayer.tsx` → `src/shared/ui/explainer/ExplainerPlayer.tsx` | `EDIT` | `+14 −6` | Move. Add `meta?: ReactNode` and `legend?: readonly LegendItem[]`. |
| `src/features/strategies/ui/explainer-drawing.ts` → `src/shared/ui/explainer/explainer-drawing.ts` | `EDIT` | `~+0 −0` | Move only. |
| `src/features/strategies/model/explainer-tweens.ts` (+ test) → `src/shared/lib/explainer-tweens.ts` | `EDIT` | `~+0 −0` | Move only. |
| `src/features/strategies/model/explainer-text.ts` (+ test) → `src/shared/lib/explainer-text.ts` | `EDIT` | `~+0 −0` | Move only. |
| `src/features/strategies/ui/explainer-scene-*.ts` (12 files), `enrichment-scenes.ts`, `explainer-scenes.ts`, `ArchitectureExplainer.tsx`, `QueryEnrichmentExplainer.tsx` | `EDIT` | `~+16 −16` | Point the imports at `@/shared/...`. |
| `apps/web-frontend-ui/project-architecture.md` | `EDIT` | `~+2 −1` | Add `explainer/` to the `shared/ui` and `shared/lib` lists. |

> [!NOTE]
> `explainer-sample.ts` and `explainer-pipeline.ts` stay in `strategies`. They hold architecture data, not engine code.

## Steps

### Unit 1 — `refactor(web): move the explainer engine to shared`

- [ ] **1. Move the engine files.** Use `git mv` for the player, the drawing module, the tweens and the text helpers, with their tests.
    - *Done when* `git status` shows renames, not new files.
- [ ] **2. Point every import at the new paths.** Use `@/shared/ui/explainer/...` and `@/shared/lib/...`.
    - *Done when* `pnpm --filter web-frontend-ui exec tsc --noEmit` passes.
- [ ] **3. Add the `meta` and `legend` props.** Keep the current text and legend as the defaults.
    - *Done when* the Architectures "How it works" tab looks the same as before.
- [ ] **4. Update the folder list of the architecture document.** Name `shared/ui/explainer/` and the two `shared/lib` files.
    - *Done when* `project-architecture.md` lists them.

> [!WARNING]
> Do not change the drawing or the timing code in this unit. A move with edits is hard to review.

## Changes

### `src/shared/ui/explainer/ExplainerPlayer.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/strategies/ui/ExplainerPlayer.tsx
+++ b/apps/web-frontend-ui/src/shared/ui/explainer/ExplainerPlayer.tsx
@@ -20,6 +20,8 @@
-const LEGEND = [
+export interface LegendItem { label: string; color: string }
+
+const PIPELINE_LEGEND: readonly LegendItem[] = [
 	{ label: "The question and model calls", color: "var(--accent-brand)" },
@@ -44,6 +46,10 @@ interface ExplainerPlayerProps
 	sceneKey: string;
+	/** The line under the chip. Defaults to the Noctule Corp sample note. */
+	meta?: ReactNode;
+	legend?: readonly LegendItem[];
 }
@@ -163,4 +169,4 @@ export function ExplainerPlayer
-				<span>
-					One example question on the Noctule Corp sample, with default
-					settings. Scores are illustrative.
-				</span>
+				<span>{meta ?? PIPELINE_META}</span>
@@ -229,1 +235,1 @@
-				{LEGEND.map((item) => (
+				{(legend ?? PIPELINE_LEGEND).map((item) => (
```

> [!DECISION]
> The engine goes to `shared` and not to the `strategies` public API. Rule 1 moves code to `shared` on its second use by another feature.

## Contracts

```ts
// shared/ui/explainer/ExplainerPlayer.tsx
export interface LegendItem { label: string; color: string }
export function ExplainerPlayer(props: {
  scene: ExplainerScene; approach: string; title: string; sceneKey: string;
  meta?: ReactNode; legend?: readonly LegendItem[];
}): JSX.Element;

// shared/ui/explainer/explainer-drawing.ts (unchanged exports)
export type ExplainerScene = (root: SVGSVGElement, timeline: ExplainerTimeline) => void;
export interface ExplainerSceneEntry { scene: ExplainerScene; approach: string }
export class ExplainerTimeline { /* to, show, step, seal, render, total */ }
export { svg, group, label, box, pill, packet, stageNode, questionCard, answerPanel, curve, strokePath, activate, COLOR };
```
