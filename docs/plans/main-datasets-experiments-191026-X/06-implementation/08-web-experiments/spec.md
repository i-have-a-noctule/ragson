# Web Experiments Implementation

## Overview

Add the **Experiments** section (`id: 'experiments'`). It has 4 views:
- **List** of saved experiments.
- **Form** for a new experiment: name, one KB, one dataset assigned to that KB, N strategies, baseline, indexes. Providers and parameters come from the shared App state.
- **Detail** with live progress, then scorecards and per-case verdicts grouped by category.
- **Compare** of two experiments.

The scorecard and per-case tables are extracted from `HistorySection`, so the history and experiments views share them.

## Files to Modify/Create

`WEB = apps/web/src`

- `WEB/lib/experiments/schemas.ts` (new): The TS types for the experiments API.
- `WEB/lib/experiments/requests.ts` (new): `readExperimentRequest(draft, parameterOverridesFor) -> ExperimentRequestRead`.
- `WEB/lib/experiments/status.ts` (new): `isExperimentActive(status)`, `experimentProgress(experiment) -> { finishedRuns, totalRuns }`.
- `WEB/lib/run/requests.ts`: Export the existing `chosenProviders`. Do not change it.
- `WEB/lib/api.ts`: Add `submitExperiment`, `listExperiments`, `getExperiment`, `compareExperiments`.
- `WEB/hooks/useExperiments.ts` (new): The list hook with refresh.
- `WEB/hooks/useExperiment.ts` (new): One experiment. It polls while the experiment is `pending`/`running`.
- `WEB/components/shared/ScorecardTable.tsx` (new): Moved from `HistorySection.tsx` (the scorecards table, `MetricText`, `DifferenceText`, `formatPercent` and the related constants).
- `WEB/components/shared/CaseVerdictTable.tsx` (new): Moved from `HistorySection.tsx` (the "Every question" table and `CaseVerdict`). It adds optional category grouping.
- `WEB/components/history/HistorySection.tsx`: `EvaluationDetail` renders `<ScorecardTable>` + `<CaseVerdictTable>`, and the moved code is deleted from this file.
- `WEB/components/experiments/ExperimentsSection.tsx` (new): The view switch.
- `WEB/components/experiments/ExperimentList.tsx` (new)
- `WEB/components/experiments/ExperimentForm.tsx` (new)
- `WEB/components/experiments/ExperimentDetail.tsx` (new)
- `WEB/components/experiments/ExperimentComparisonView.tsx` (new)
- `WEB/components/App.tsx`:
  - Render `<ExperimentsSection …/>` when `section === 'experiments'`.
  - The `experiments` sidebar group renders `ProviderRolePickers` (shared) with the App `providerSelections` / `changeProviderSelections`, and a `SideNote`.

## Implementation Guidelines

### `lib/experiments/schemas.ts`

```ts
import type { ProviderSelections } from '../providers/schemas';
import type {
	EvaluationCase,
	JobStatus,
	ProviderProvenance,
	StrategyName,
	StrategyParameterOverrides,
	StrategyRun,
	StrategyScorecard,
} from '../schemas';

export interface ExperimentRequest {
	name: string;
	dataset_id: string;
	knowledge_base_id: string;
	strategies: StrategyName[];
	index_ids: string[];
	providers: ProviderSelections;
	parameters: StrategyParameterOverrides;
	baseline_strategy: StrategyName | null;
}

export interface ExperimentSubmission {
	experiment_id: string;
	name: string;
	status: JobStatus;
	status_url: string;
}

export interface ExperimentCaseResult {
	case: EvaluationCase;
	category: string | null;
	runs: StrategyRun[];
}

export interface Experiment {
	experiment_id: string;
	name: string;
	dataset_id: string;
	dataset_name: string;
	knowledge_base_id: string;
	strategies: StrategyName[];
	index_ids: string[];
	baseline_strategy: StrategyName;
	correctness_judge_configured: boolean;
	cases: ExperimentCaseResult[];
	providers_used?: ProviderProvenance[];
	status: JobStatus;
	scorecards: StrategyScorecard[];
	created_at: string;
	started_at: string | null;
	finished_at: string | null;
}

export interface ExperimentSummary {
	experiment_id: string;
	name: string;
	dataset_id: string;
	dataset_name: string | null;
	knowledge_base_id: string | null;
	strategies: StrategyName[];
	status: JobStatus;
	created_at: string;
	finished_at: string | null;
}

export interface ScorecardDifference {
	strategy: StrategyName;
	index_id: string;
	metric_deltas: Record<string, number>;
}

export interface ExperimentComparison {
	baseline: ExperimentSummary;
	comparison: ExperimentSummary;
	scorecard_differences: ScorecardDifference[];
}

export interface ExperimentDraft {
	name: string;
	knowledgeBaseId: string | null;
	datasetId: string | null;
	strategies: ReadonlySet<StrategyName>;
	unavailableStrategies: ReadonlySet<StrategyName>;
	baselineStrategy: StrategyName | null;
	indexIds: string[];
	providers: ProviderSelections;
}

export type ExperimentRequestRead = { ok: true; request: ExperimentRequest } | { ok: false; message: string };
```

Look in `lib/schemas.ts` for how `BatchRequest.parameters` is typed today (`StrategyParameterOverrides`). Use the same type. If `JobStatus` / `ProviderProvenance` are not exported, export them.

### `lib/experiments/requests.ts`

```ts
import { PROVIDER_ROLES, ROLE_LABELS } from '../providers/schemas';
import { chosenProviders } from '../run/requests';
import type { StrategyName, StrategyParameterOverrides } from '../schemas';
import { STRATEGIES } from '../strategies';
import type { ExperimentDraft, ExperimentRequestRead } from './schemas';

export function readExperimentRequest(
	draft: ExperimentDraft,
	parameterOverridesFor: (strategies: StrategyName[]) => StrategyParameterOverrides,
): ExperimentRequestRead {
	const name = draft.name.trim();
	if (!name) return { ok: false, message: 'Name the experiment first.' };
	if (!draft.knowledgeBaseId) return { ok: false, message: 'Pick a knowledge base.' };
	if (!draft.datasetId) return { ok: false, message: 'Pick a dataset assigned to that knowledge base.' };
	const strategies = STRATEGIES.map((strategy) => strategy.id).filter(
		(id) => draft.strategies.has(id) && !draft.unavailableStrategies.has(id),
	);
	if (strategies.length === 0) return { ok: false, message: 'Pick at least one architecture to compare.' };
	if (draft.indexIds.length === 0) return { ok: false, message: 'Pick at least one index to run against.' };
	const roleMissingModel = PROVIDER_ROLES.find((role) => draft.providers[role] && !draft.providers[role]?.model.trim());
	if (roleMissingModel) return { ok: false, message: `Pick a model for ${ROLE_LABELS[roleMissingModel]} or set it back to Default.` };
	const baselineStrategy = draft.baselineStrategy && strategies.includes(draft.baselineStrategy) ? draft.baselineStrategy : null;
	return {
		ok: true,
		request: {
			name,
			dataset_id: draft.datasetId,
			knowledge_base_id: draft.knowledgeBaseId,
			strategies,
			index_ids: draft.indexIds,
			providers: chosenProviders(draft.providers),
			parameters: parameterOverridesFor(strategies),
			baseline_strategy: baselineStrategy,
		},
	};
}
```

### `lib/experiments/status.ts`

```ts
import type { JobStatus } from '../schemas';
import type { Experiment } from './schemas';

const ACTIVE_STATUSES: ReadonlySet<JobStatus> = new Set(['pending', 'running']);
const FINISHED_RUN_STATUSES = new Set(['done', 'failed']);

export const isExperimentActive = (status: JobStatus) => ACTIVE_STATUSES.has(status);

export function experimentProgress(experiment: Experiment) {
	const runs = experiment.cases.flatMap((caseResult) => caseResult.runs);
	return {
		finishedRuns: runs.filter((run) => FINISHED_RUN_STATUSES.has(run.status)).length,
		totalRuns: runs.length,
	};
}
```

### `lib/api.ts` additions

```ts
const experimentPath = (experimentId: string) => `/experiments/${encodeURIComponent(experimentId)}`;

export const submitExperiment = (experimentRequest: ExperimentRequest) =>
	request<ExperimentSubmission>('/experiments', { method: 'POST', body: JSON.stringify(experimentRequest) });

export const listExperiments = () => request<ExperimentSummary[]>('/experiments');

export const getExperiment = (experimentId: string) => request<Experiment>(experimentPath(experimentId));

export const compareExperiments = (experimentId: string, baselineExperimentId: string) =>
	request<ExperimentComparison>(
		`${experimentPath(experimentId)}/comparison?${new URLSearchParams({ baseline_experiment_id: baselineExperimentId })}`,
	);
```

### `hooks/useExperiments.ts`

Use the same shape as `useDatasets` (module 07): `ExperimentListState = loading | ready(experiments) | failed(message)`, with `refresh`.

### `hooks/useExperiment.ts`

```ts
const EXPERIMENT_POLL_INTERVAL_MS = 2000;

export type ExperimentState =
	| { status: 'loading' }
	| { status: 'ready'; experiment: Experiment }
	| { status: 'failed'; message: string };

export function useExperiment(experimentId: string) {
	const [state, setState] = useState<ExperimentState>({ status: 'loading' });

	const reload = useCallback(async () => {
		try {
			setState({ status: 'ready', experiment: await getExperiment(experimentId) });
		} catch (error) {
			setState({ status: 'failed', message: messageOf(error, 'Could not load this experiment.') });
		}
	}, [experimentId]);

	useEffect(() => {
		setState({ status: 'loading' });
		void reload();
	}, [reload]);

	const isActive = state.status === 'ready' && isExperimentActive(state.experiment.status);
	useEffect(() => {
		if (!isActive) return;
		const pollTimer = window.setTimeout(() => void reload(), EXPERIMENT_POLL_INTERVAL_MS);
		return () => window.clearTimeout(pollTimer);
	}, [state, isActive, reload]);

	return { state, reload };
}
```

This polling pattern comes from `hooks/useIndexCatalog.ts`: a `setTimeout` that re-arms on each state change, and stops when the experiment is no longer active.

### Shared tables (extraction from `HistorySection.tsx`)

**`components/shared/ScorecardTable.tsx`**

- Move `PERCENT`, `PERCENT_DECIMAL_PLACES`, `CORRECTNESS_THRESHOLD`, `formatPercent`, `MetricText`, `DifferenceText` and `CaseVerdict` here unchanged. `CORRECTNESS_THRESHOLD` and `CaseVerdict` go to `CaseVerdictTable.tsx` if only that file uses them. Export what the other file needs.
- Export:

```tsx
interface ScorecardTableProps {
	scorecards: StrategyScorecard[];
	baselineStrategy: StrategyName;
}
export function ScorecardTable({ scorecards, baselineStrategy }: ScorecardTableProps)
```

- It renders the current `table.scoreboard` from `EvaluationDetail` (the `.table-scroll` wrapper included), and only that.

**`components/shared/CaseVerdictTable.tsx`**

```tsx
interface CaseVerdictRow {
	case: EvaluationCase;
	category?: string | null;
	runs: StrategyRun[];
}
interface CaseVerdictTableProps {
	strategies: StrategyName[];
	rows: CaseVerdictRow[];
	groupByCategory?: boolean;
}
export function CaseVerdictTable({ strategies, rows, groupByCategory = false }: CaseVerdictTableProps)
```

- It renders the current "Every question" table.
- With `groupByCategory`, it sorts the rows by category (uncategorized last). Before each new category, it inserts a full-width `<tr><th colSpan={strategies.length + 1} scope="rowgroup">{category ?? 'Uncategorized'}</th></tr>`.

**`HistorySection.tsx::EvaluationDetail`** keeps its block heads and copy. It replaces the two inline tables with `<ScorecardTable scorecards={job.scorecards} baselineStrategy={job.baseline_strategy} />` and `<CaseVerdictTable strategies={job.strategies} rows={job.cases} />`. Delete the moved helpers from this file.

### Components

Use the same markup and classes as module 07 and `HistorySection.tsx` (`history-detail`, `block`, `block-head`, `block-title`, `hint`, `btn btn-quiet`, `btn btn-primary`, `history-empty`). Show statuses with the existing `components/shared/StatusPill.tsx`. Load the `frontend-design` skill before you write the UI.

**`ExperimentsSection.tsx`**

```tsx
type ExperimentsView =
	| { kind: 'list' }
	| { kind: 'form' }
	| { kind: 'detail'; experimentId: string }
	| { kind: 'compare'; experimentId: string; baselineExperimentId: string };

interface ExperimentsSectionProps {
	knowledgeBases: KnowledgeBasesState;
	indexCatalog: IndexCatalog;
	isIndexCatalogLoaded: boolean;
	unavailableStrategies: UnavailableStrategies;
	providerSelections: ProviderSelections;
	parameterOverridesFor: (strategies: StrategyName[]) => StrategyParameterOverrides;
	onShowDatasets: () => void;
}
```

- It holds `const [view, setView] = useState<ExperimentsView>({ kind: 'list' })` and `const experiments = useExperiments()`.
- `list` shows the intro (`h1.display` "Experiments", with this hint: "Run a dataset over one knowledge base with several architectures and compare the scores."), a "New experiment" `btn btn-primary` that goes to `form`, and `ExperimentList`.
- `form` shows `ExperimentForm`. On submitted, it goes to `detail` and calls `experiments.refresh()`.
- `detail` shows `ExperimentDetail`.
- `compare` shows `ExperimentComparisonView`.
- Every non-list view has a "Back to experiments" button that goes to `list` and refreshes.

**`ExperimentList.tsx`**

- It is a `table.scoreboard` with these columns:
  - Name (a button that opens detail)
  - Knowledge base (`knowledge_base_id ?? '—'`)
  - Dataset (`dataset_name ?? dataset_id`)
  - Architectures (`strategies.map((strategy) => strategyInfo(strategy).shortLabel).join(', ')`)
  - Status (`StatusPill`)
  - Created (`formatDateTime`)
- The empty state is "No experiments yet. Create one to compare architectures on a dataset."

**`ExperimentForm.tsx`**

Local state:
- `name`
- `knowledgeBaseId: string | null` (the default is the first ingested KB)
- `datasetId: string | null`
- `strategies: Set<StrategyName>` (the default is every available strategy)
- `baselineStrategy: StrategyName | null`
- `indexIds: string[]` (the default is `['default']`)
- `submission: { status: 'idle' } | { status: 'submitting' } | { status: 'failed'; message: string }`

Fields, top to bottom:
1. Name input (`maxLength={120}`, the constant `EXPERIMENT_NAME_MAXIMUM_LENGTH`).
2. Knowledge base `<select>`. It lists only `knowledgeBases.knowledgeBases.filter((knowledgeBase) => knowledgeBase.ingested)`. A KB that is not ingested is not offered, and the hint says "Ingest a knowledge base in Knowledge bases first." A change resets `datasetId` and `indexIds`.
3. Dataset `<select>`. It is fed by `useDatasets(knowledgeBaseId)`, so it lists only the datasets assigned to that KB. Each option is `${name} · ${case_count} cases`, and it is `disabled` when `case_count === 0`. When the list is empty, it shows "No dataset is assigned to this knowledge base." and a `btn btn-quiet` "Open Datasets" that calls `onShowDatasets`.
4. Architectures: an `OptionCheckbox` per `STRATEGIES` entry. It is disabled with `tooltip={unavailableStrategies.get(id)}` when the strategy is unavailable.
5. Baseline `<select>`: the chosen strategies, with the default "First selected".
6. Indexes: an `OptionCheckbox` per `indexesOf(indexCatalog, knowledgeBaseId)` entry with `status === 'ready'`.
7. A summary line: `${caseCount} questions × ${strategyCount} architectures × ${indexCount} indexes = ${runCount} runs`.
8. Submit `btn btn-primary` "Run experiment".

On submit:
1. `const read = readExperimentRequest({...}, parameterOverridesFor)`.
2. If not ok, show `<Alert>` with `read.message`.
3. If ok, `const submission = await submitExperiment(read.request)`, then `onSubmitted(submission.experiment_id)`.
4. On an API failure, show `messageOf(error, 'Could not start the experiment.')`. The backend 409 messages ("dataset … is not assigned…", "knowledge base … not ingested") surface as-is.

**`ExperimentDetail.tsx`**

- It takes the props `{ experimentId: string; onCompare: (baselineExperimentId: string) => void }` and uses `useExperiment(experimentId)`, `useExperiments()` (for the compare picker) and `useDatasets()` (for the "(deleted)" marker).
- The head is `h2.block-title` with the experiment name. The hint is `${knowledge_base_id} · ${dataset_name}${isDatasetDeleted ? ' (deleted)' : ''} · ${cases.length} questions · ${formatDateTime(created_at)}`. Then come `StatusPill` and `ProvenanceList providers={providers_used}`.
- While the experiment is active: a progress line `${finishedRuns} of ${totalRuns} runs finished` from `experimentProgress`, and a native `<progress value={finishedRuns} max={totalRuns}>`.
- When it is complete, show these blocks:
  - "Scorecards": `<ScorecardTable scorecards={experiment.scorecards} baselineStrategy={experiment.baseline_strategy} />`, with the judge note copied from `EvaluationDetail`.
  - "Every question": `<CaseVerdictTable strategies={experiment.strategies} rows={experiment.cases} groupByCategory={hasCategories} />`, where `hasCategories = experiment.cases.some((caseResult) => caseResult.category !== null)`.
  - "Compare": a `<select>` of the other experiments that are `completed` and have the same `knowledge_base_id`, and a `btn btn-quiet` "Compare" that calls `onCompare(selectedId)`. With no candidates, the hint says "Run another experiment on this knowledge base to compare."
- A `failed` status shows `<Alert>` "This experiment failed. Check the backend logs for the failing runs." The per-case table still shows partial results.
- The fetch states are `failed` (`<Alert>` with the message; 410 gives "saved in a format this version cannot read") and `loading` (a skeleton).

**`ExperimentComparisonView.tsx`**

- It takes the props `{ experimentId: string; baselineExperimentId: string }` and calls `compareExperiments(experimentId, baselineExperimentId)` once, with loading/failed/ready state in the component (the same pattern as `useExperiment`, without polling).
- The head is "`${comparison.name}` vs `${baseline.name}`".
- It shows a `table.scoreboard` with one row per `scorecard_differences` entry (`strategyInfo(strategy).label` + `index-chip`) and these columns: Passed checks (`gate_pass_rate`), Correct (`correctness_probability`), Source recall (`source_recall`) and Latency (`latency_ms`).
- Show each delta signed: `+4%` / `−3%` for rate metrics (×100, 0 decimals), and `±x.xs` for latency (`/ MILLISECONDS_PER_SECOND`, 1 decimal).
- Use `data-trend="better" | "worse" | "same"` on the cell. Latency is better when the delta is negative. Add CSS for `[data-trend]` in `styles/global.css` with the existing success/danger tokens only if no existing class fits.
- When the list is empty, the hint says "These experiments share no architecture and index pair."

### `App.tsx`

```tsx
experiments: (
	<>
		<SideNote title="Experiments">
			An experiment runs every question of one dataset on one knowledge base with each selected architecture, then
			scores the answers against the expected ones. Parameters come from Settings.
		</SideNote>
		<ProviderRolePickers
			providers={providers.state}
			selections={providerSelections}
			onSelectionsChange={changeProviderSelections}
		/>
	</>
),
```

Use the real prop names of `ProviderRolePickers` (`providers`, `selections`, `onSelectionsChange` in `ProviderRolePickers.tsx:48`). If `PlaygroundSettings` wraps it in a side-group container, use the same wrapper.

```tsx
{section === 'experiments' && (
	<ExperimentsSection
		knowledgeBases={backend.knowledgeBases}
		indexCatalog={indexCatalog.catalog}
		isIndexCatalogLoaded={indexCatalog.isLoaded}
		unavailableStrategies={unavailableStrategies}
		providerSelections={providerSelections}
		parameterOverridesFor={parameters.parameterOverridesFor}
		onShowDatasets={() => showSection('datasets')}
	/>
)}
```

## Dependencies

- Module 05 (the backend experiment contract), module 06 (`StrategyRun`, shared `ProviderRolePickers`, the `experiments` section id) and module 07 (`useDatasets`).
- Existing: `STRATEGIES` / `strategyInfo` / `UnavailableStrategies` (`lib/strategies.ts`), `indexesOf` (`lib/indexes/catalog.ts`), `useParameterCatalog().parameterOverridesFor`, `StatusPill`, `ProvenanceList`, `Alert` and `OptionCheckbox`.

## Integration Notes

- `GET /experiments` returns the newest first, at most 50 by default. The list does not page. This is a deliberate simplification. Revisit it when users keep more than 50 experiments.
- Comparison deltas are `comparison − baseline`. The backend rounds them (`METRIC_DELTA_DECIMAL_PLACES`), and the web formats them only.
- The History section keeps the legacy "Dataset evaluation" detail through the shared tables. New dataset runs appear only in Experiments.
