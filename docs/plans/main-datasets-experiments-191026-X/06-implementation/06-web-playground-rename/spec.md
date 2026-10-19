# Web Playground Rename Implementation

## Overview

The single-question comparison section becomes **Playground**. This frees the word "Experiments" for dataset experiments (project rule: "experiment" never means a single run). The change is a mechanical rename plus the new `experiments` section id. It has no behavior change.

## Files to Modify/Create

`WEB = apps/web/src`

- `WEB/lib/run/schemas.ts`:
  - `AppSection = 'playground' | 'experiments' | 'chunking' | 'history' | 'settings' | 'providers' | 'infrastructure' | 'datasets'`
  - Rename `ExperimentSelection` → `PlaygroundSelection`.
- `WEB/lib/schemas.ts`: Rename `interface ExperimentRun` → `interface StrategyRun`. The name and fields now match the backend `StrategyRun`.
- `WEB/lib/run/{runs,requests,metrics}.ts`, `WEB/components/history/HistorySection.tsx`: Update the type imports (`StrategyRun`, `PlaygroundSelection`).
- `git mv WEB/components/experiment WEB/components/playground`. Inside it:
  - `git mv ExperimentSection.tsx PlaygroundSection.tsx`. Export `PlaygroundSection`, props `PlaygroundSectionProps`.
  - `git mv ExperimentSettings.tsx PlaygroundSettings.tsx`. Export `PlaygroundSettings`, props `PlaygroundSettingsProps`.
  - The other files keep their names. Update their `ExperimentRun` imports.
- `git mv WEB/components/playground/ProviderRolePickers.tsx WEB/components/shared/ProviderRolePickers.tsx`. Module 08 also uses it.
- `git mv WEB/hooks/useExperimentRun.ts WEB/hooks/usePlaygroundRun.ts`. Export `usePlaygroundRun`.
- `WEB/components/shell/sections.ts`: The new `SECTIONS` list is below.
- `WEB/hooks/useSection.ts`: The new hashes and default are below.
- `WEB/components/App.tsx`:
  - Use the new imports and names.
  - Every `'experiment'` becomes `'playground'`.
  - `const experiment = useExperimentRun()` becomes `const playground = usePlaygroundRun()`, and all `experiment.` uses change to match.
  - The `sidebarGroups` key `experiment` becomes `playground`.
  - Add the `experiments` key (module 08 fills it; use `null` until then).
  - Update the copy (below).

## Implementation Guidelines

### `sections.ts`

```ts
import { Database, FlaskConical, History, Layers, MessageSquareText, Plug, Server, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import type { AppSection } from '@/lib/run/schemas';

export const SECTIONS: SectionInfo[] = [
	{ id: 'playground', label: 'Playground', shortcutKey: '1', Icon: MessageSquareText },
	{ id: 'chunking', label: 'Knowledge bases', shortcutKey: '2', Icon: Layers },
	{ id: 'history', label: 'History', shortcutKey: '3', Icon: History },
	{ id: 'providers', label: 'Providers', shortcutKey: '4', Icon: Plug },
	{ id: 'settings', label: 'Settings', shortcutKey: '5', Icon: SlidersHorizontal },
	{ id: 'infrastructure', label: 'Infrastructure', shortcutKey: '6', Icon: Server },
	{ id: 'datasets', label: 'Datasets', shortcutKey: '7', Icon: Database },
	{ id: 'experiments', label: 'Experiments', shortcutKey: '8', Icon: FlaskConical },
];
```

The existing shortcut keys do not change. `lucide-react@^1.58` exports `MessageSquareText`. If the installed version does not, use `MessagesSquare`.

### `useSection.ts`

```ts
const SECTION_HASHES: Record<AppSection, string> = {
	playground: '',
	experiments: '#experiments',
	chunking: '#chunking',
	history: '#history',
	settings: '#settings',
	providers: '#providers',
	infrastructure: '#infrastructure',
	datasets: '#datasets',
};

function sectionFromLocation(): AppSection {
	const hashedSection = Object.entries(SECTION_HASHES).find(([, hash]) => hash && hash === location.hash);
	return (hashedSection?.[0] as AppSection | undefined) ?? 'playground';
}
```

### `App.tsx` copy updates

- In the `chunking` side note, replace "then select them in Experiment: every architecture runs once per index." with "then select them in Playground or Experiments: every architecture runs once per index."
- In the `providers` side note, replace "Pick per-role providers for a run in Experiment." with "Pick per-role providers for a run in Playground or Experiments."
- In the `history` side note, replace "Every finished comparison, dataset evaluation and single execution is saved…" with "Every finished comparison and single execution is saved in the active app database. Dataset experiments live in Experiments." Keep the second sentence.

### Verification (must be empty)

```bash
grep -rn "ExperimentRun\b\|useExperimentRun\|ExperimentSection\|ExperimentSettings\|ExperimentSelection\|components/experiment/\|'experiment'" apps/web/src
```

Then run `make build-web`.

## Dependencies

There are no new packages. `lucide-react` is already installed.

## Integration Notes

- Module 08 adds `components/experiments/` (plural) for dataset experiments. The singular `components/experiment/` must not exist after this module.
- Module 08 imports `StrategyRun` (renamed here) in `lib/experiments/schemas.ts` and imports `ProviderRolePickers` from `@/components/shared/ProviderRolePickers`.
