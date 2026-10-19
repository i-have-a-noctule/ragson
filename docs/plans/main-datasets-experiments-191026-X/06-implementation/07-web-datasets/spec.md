# Web Datasets Implementation

## Overview

Replace the empty Datasets section with:
- a dataset list
- create and JSON import
- an editor (details, KB assignment, cases CRUD with a category filter, export, delete)

Add a datasets panel to the Knowledge bases view, so the user can assign datasets from the KB side. Show `experiments_copied` in the database-copy messages.

## Files to Modify/Create

`WEB = apps/web/src`

- `WEB/lib/datasets/schemas.ts` (new): The TS types that mirror the backend DTOs.
- `WEB/lib/datasets/cases.ts` (new): Pure helpers: `categoriesOf`, `casesInCategory`, `parseSourcePaths`, `formatSourcePaths`, `readDatasetFile`, `downloadDatasetFile`.
- `WEB/lib/api.ts`: The 11 dataset functions.
- `WEB/hooks/useDatasets.ts` (new): The list hook with refresh.
- `WEB/hooks/useDataset.ts` (new): One dataset plus mutations.
- `WEB/components/datasets/DatasetsSection.tsx`: Rewrite as list ⇄ editor.
- `WEB/components/datasets/DatasetList.tsx` (new)
- `WEB/components/datasets/DatasetCreateForm.tsx` (new)
- `WEB/components/datasets/DatasetImportButton.tsx` (new)
- `WEB/components/datasets/DatasetEditor.tsx` (new)
- `WEB/components/datasets/DatasetCaseForm.tsx` (new): Used both to add and to edit a case.
- `WEB/components/datasets/KnowledgeBasePicker.tsx` (new): Checkbox list of KBs.
- `WEB/components/chunking/KnowledgeBaseDatasets.tsx` (new): A block per KB with a dataset checkbox list.
- `WEB/components/chunking/ChunkingSection.tsx`: Render `<KnowledgeBaseDatasets knowledgeBaseIds={…} />` after the "Indexes" `<section>`.
- `WEB/components/App.tsx`: `{section === 'datasets' && <DatasetsSection knowledgeBases={backend.knowledgeBases} />}`. The `datasets` sidebar group becomes a `SideNote` (copy below).
- `WEB/lib/infrastructure/schemas.ts`: Add `experiments_copied: number` to `DatabaseCopyStatus`.
- `WEB/components/infrastructure/InfrastructureKindBlock.tsx`: Change the copy-finished text (line 42).
- `WEB/components/infrastructure/DatabaseSwitchDialog.tsx`: Where the dialog says it copies runs and datasets, add "and experiments".

## Implementation Guidelines

### `lib/datasets/schemas.ts`

```ts
export type DatasetSource = 'user' | 'seed';

export interface DatasetCase {
	case_id: string;
	question: string;
	expected_answer: string;
	category: string | null;
	expected_source_paths: string[];
}

export interface Dataset {
	dataset_id: string;
	name: string;
	description: string;
	source: DatasetSource;
	knowledge_base_ids: string[];
	cases: DatasetCase[];
	created_at: string;
	updated_at: string;
}

export interface DatasetSummary {
	dataset_id: string;
	name: string;
	description: string;
	source: DatasetSource;
	knowledge_base_ids: string[];
	case_count: number;
	created_at: string;
	updated_at: string;
}

export interface DatasetCaseDraft {
	question: string;
	expected_answer: string;
	category: string | null;
	expected_source_paths: string[];
}

export type DatasetCasePatch = Partial<DatasetCaseDraft>;

export interface DatasetDraft {
	name: string;
	description: string;
	knowledge_base_ids: string[];
	cases: DatasetCaseDraft[];
}

export interface DatasetPatch {
	name?: string;
	description?: string;
}

export interface DatasetFileCase extends DatasetCaseDraft {
	case_id: string | null;
}

export interface DatasetFile {
	dataset_id: string | null;
	name: string;
	description: string;
	knowledge_base_ids: string[];
	cases: DatasetFileCase[];
}

export type DatasetFileRead = { ok: true; datasetFile: DatasetFile } | { ok: false; message: string };
```

### `lib/api.ts` additions

```ts
import type {
	Dataset,
	DatasetCase,
	DatasetCaseDraft,
	DatasetCasePatch,
	DatasetDraft,
	DatasetFile,
	DatasetPatch,
	DatasetSummary,
} from './datasets/schemas';

const datasetPath = (datasetId: string) => `/datasets/${encodeURIComponent(datasetId)}`;
const datasetCasePath = (datasetId: string, caseId: string) =>
	`${datasetPath(datasetId)}/cases/${encodeURIComponent(caseId)}`;

export function listDatasets(knowledgeBaseId: string | null = null) {
	const query = knowledgeBaseId ? `?${new URLSearchParams({ knowledge_base_id: knowledgeBaseId })}` : '';
	return request<DatasetSummary[]>(`/datasets${query}`);
}

export const getDataset = (datasetId: string) => request<Dataset>(datasetPath(datasetId));

export const createDataset = (draft: DatasetDraft) =>
	request<Dataset>('/datasets', { method: 'POST', body: JSON.stringify(draft) });

export const importDataset = (datasetFile: DatasetFile) =>
	request<Dataset>('/datasets/import', { method: 'POST', body: JSON.stringify(datasetFile) });

export const exportDataset = (datasetId: string) => request<DatasetFile>(`${datasetPath(datasetId)}/export`);

export const updateDataset = (datasetId: string, patch: DatasetPatch) =>
	request<Dataset>(datasetPath(datasetId), { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteDataset = (datasetId: string) => request<void>(datasetPath(datasetId), { method: 'DELETE' });

export const assignDatasetKnowledgeBases = (datasetId: string, knowledgeBaseIds: string[]) =>
	request<Dataset>(`${datasetPath(datasetId)}/knowledge-bases`, {
		method: 'PUT',
		body: JSON.stringify({ knowledge_base_ids: knowledgeBaseIds }),
	});

export const addDatasetCase = (datasetId: string, draft: DatasetCaseDraft) =>
	request<DatasetCase>(`${datasetPath(datasetId)}/cases`, { method: 'POST', body: JSON.stringify(draft) });

export const updateDatasetCase = (datasetId: string, caseId: string, patch: DatasetCasePatch) =>
	request<DatasetCase>(datasetCasePath(datasetId, caseId), { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteDatasetCase = (datasetId: string, caseId: string) =>
	request<void>(datasetCasePath(datasetId, caseId), { method: 'DELETE' });
```

### `lib/datasets/cases.ts`

```ts
import type { DatasetCase, DatasetFile, DatasetFileRead } from './schemas';

const SOURCE_PATH_SEPARATOR = /[\n,]/;
const EXPORT_INDENT_SPACES = 2;
const UNREADABLE_FILE_MESSAGE = 'This file is not a dataset JSON file. Export a dataset to see the expected format.';

export const categoriesOf = (cases: DatasetCase[]) =>
	[...new Set(cases.map((datasetCase) => datasetCase.category).filter((category): category is string => category !== null))].sort();

export const casesInCategory = (cases: DatasetCase[], category: string | null) =>
	category === null ? cases : cases.filter((datasetCase) => datasetCase.category === category);

export const parseSourcePaths = (typedPaths: string) =>
	typedPaths.split(SOURCE_PATH_SEPARATOR).map((path) => path.trim()).filter(Boolean);

export const formatSourcePaths = (paths: string[]) => paths.join('\n');

const isDatasetFileShape = (candidate: unknown): candidate is DatasetFile =>
	typeof candidate === 'object' &&
	candidate !== null &&
	typeof (candidate as { name?: unknown }).name === 'string' &&
	Array.isArray((candidate as { cases?: unknown }).cases);

export async function readDatasetFile(file: File): Promise<DatasetFileRead> {
	try {
		const parsedFile: unknown = JSON.parse(await file.text());
		if (!isDatasetFileShape(parsedFile)) return { ok: false, message: UNREADABLE_FILE_MESSAGE };
		return { ok: true, datasetFile: parsedFile };
	} catch {
		return { ok: false, message: UNREADABLE_FILE_MESSAGE };
	}
}

export function downloadDatasetFile(datasetFile: DatasetFile, fileName: string) {
	const fileUrl = URL.createObjectURL(
		new Blob([JSON.stringify(datasetFile, null, EXPORT_INDENT_SPACES)], { type: 'application/json' }),
	);
	const downloadLink = document.createElement('a');
	downloadLink.href = fileUrl;
	downloadLink.download = fileName;
	downloadLink.click();
	URL.revokeObjectURL(fileUrl);
}
```

The client checks the shape only loosely, because the backend validates the full shape and returns 422 messages.

### `hooks/useDatasets.ts`

```ts
import { useCallback, useEffect, useRef, useState } from 'react';
import { listDatasets, messageOf } from '@/lib/api';
import type { DatasetSummary } from '@/lib/datasets/schemas';

export type DatasetListState =
	| { status: 'loading' }
	| { status: 'ready'; datasets: DatasetSummary[] }
	| { status: 'failed'; message: string };

export function useDatasets(knowledgeBaseId: string | null = null) {
	const [state, setState] = useState<DatasetListState>({ status: 'loading' });
	const latestRequest = useRef(0);

	const refresh = useCallback(async () => {
		latestRequest.current += 1;
		const requestNumber = latestRequest.current;
		try {
			const datasets = await listDatasets(knowledgeBaseId);
			if (requestNumber === latestRequest.current) setState({ status: 'ready', datasets });
		} catch (error) {
			if (requestNumber === latestRequest.current) {
				setState({ status: 'failed', message: messageOf(error, 'Could not load datasets.') });
			}
		}
	}, [knowledgeBaseId]);

	useEffect(() => {
		setState({ status: 'loading' });
		void refresh();
	}, [refresh]);

	return { state, refresh };
}
```

### `hooks/useDataset.ts`

The hook loads one dataset. Each mutation calls the API, updates the local `Dataset`, and returns `{ ok: true } | { ok: false; message }`. The components show the message with `components/shared/Alert.tsx`.

```ts
import { useCallback, useEffect, useState } from 'react';
import {
	addDatasetCase, assignDatasetKnowledgeBases, deleteDatasetCase, getDataset, messageOf,
	updateDataset, updateDatasetCase,
} from '@/lib/api';
import type { Dataset, DatasetCaseDraft, DatasetCasePatch, DatasetPatch } from '@/lib/datasets/schemas';

export type DatasetState =
	| { status: 'loading' }
	| { status: 'ready'; dataset: Dataset }
	| { status: 'failed'; message: string };

export type DatasetMutationOutcome = { ok: true } | { ok: false; message: string };

async function mutationOutcome(mutation: () => Promise<void>, fallbackMessage: string): Promise<DatasetMutationOutcome> {
	try {
		await mutation();
		return { ok: true };
	} catch (error) {
		return { ok: false, message: messageOf(error, fallbackMessage) };
	}
}

export function useDataset(datasetId: string) {
	const [state, setState] = useState<DatasetState>({ status: 'loading' });

	const reload = useCallback(async () => {
		try {
			setState({ status: 'ready', dataset: await getDataset(datasetId) });
		} catch (error) {
			setState({ status: 'failed', message: messageOf(error, 'Could not load this dataset.') });
		}
	}, [datasetId]);

	useEffect(() => {
		setState({ status: 'loading' });
		void reload();
	}, [reload]);

	const showDataset = (dataset: Dataset) => setState({ status: 'ready', dataset });

	const saveDetails = (patch: DatasetPatch) =>
		mutationOutcome(async () => showDataset(await updateDataset(datasetId, patch)), 'Could not save the dataset.');

	const assignKnowledgeBases = (knowledgeBaseIds: string[]) =>
		mutationOutcome(
			async () => showDataset(await assignDatasetKnowledgeBases(datasetId, knowledgeBaseIds)),
			'Could not change the knowledge bases.',
		);

	const addCase = (draft: DatasetCaseDraft) =>
		mutationOutcome(async () => {
			await addDatasetCase(datasetId, draft);
			await reload();
		}, 'Could not add the case.');

	const saveCase = (caseId: string, patch: DatasetCasePatch) =>
		mutationOutcome(async () => {
			await updateDatasetCase(datasetId, caseId, patch);
			await reload();
		}, 'Could not save the case.');

	const removeCase = (caseId: string) =>
		mutationOutcome(async () => {
			await deleteDatasetCase(datasetId, caseId);
			await reload();
		}, 'Could not delete the case.');

	return { state, reload, saveDetails, assignKnowledgeBases, addCase, saveCase, removeCase };
}
```

### Components

Mirror these existing patterns:
- the markup and classes of `ChunkingSection.tsx` (`workspace-section`, `intro`, `display`, `block`, `block-head`, `block-title`, `panel-title`, `hint`, `table-scroll`, `scoreboard`, `sticky-col`)
- the buttons (`btn btn-primary`, `btn btn-quiet`)
- the form fields of `ConnectionForm.tsx` (labels + `field-textarea`, `<select>`)
- `OptionCheckbox` for every checkbox list
- the two-click delete confirmation of `ChunkingSection.tsx::DeleteIndexButton`

Follow `apps/web/DESIGN.md`. Add new CSS to `WEB/styles/global.css` only if no existing class fits, and use the existing tokens. Load the `frontend-design` skill before you write the UI.

**`DatasetsSection.tsx`**

```tsx
interface DatasetsSectionProps {
	knowledgeBases: KnowledgeBasesState;
}

export function DatasetsSection({ knowledgeBases }: DatasetsSectionProps) {
	const [openDatasetId, setOpenDatasetId] = useState<string | null>(null);
	const datasets = useDatasets();
	const knowledgeBaseIds = knowledgeBases.status === 'ready' ? knowledgeBases.knowledgeBases.map((knowledgeBase) => knowledgeBase.id) : [];
	const closeEditor = () => {
		setOpenDatasetId(null);
		void datasets.refresh();
	};
	if (openDatasetId) {
		return <DatasetEditor datasetId={openDatasetId} knowledgeBaseIds={knowledgeBaseIds} onClose={closeEditor} />;
	}
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="datasets-title">
				<h1 className="display" id="datasets-title">Datasets</h1>
				<p className="hint">Questions with their expected answers. Assign a dataset to knowledge bases, then run it in Experiments.</p>
			</section>
			<DatasetCreateForm knowledgeBaseIds={knowledgeBaseIds} onCreated={(dataset) => setOpenDatasetId(dataset.dataset_id)} />
			<DatasetImportButton onImported={(dataset) => setOpenDatasetId(dataset.dataset_id)} />
			<DatasetList state={datasets.state} onOpen={setOpenDatasetId} />
		</div>
	);
}
```

**`DatasetList.tsx`**

- It takes the props `{ state: DatasetListState; onOpen: (datasetId: string) => void }`.
- `loading` shows `<span className="skeleton skeleton-node" />`. `failed` shows `<Alert>` with the message. When the list is empty, it shows `<div className="history-empty"><p>No datasets yet. Create one or import a JSON file.</p></div>`.
- `ready` shows a `table.scoreboard` with these columns:
  - Name (a `button` that calls `onOpen`)
  - Knowledge bases (`knowledge_base_ids.join(', ')`, or "Not assigned")
  - Cases (`formatInt(case_count)`)
  - Source ("Seed file" / "Created here")
  - Updated (`formatDateTime(updated_at)`)

**`DatasetCreateForm.tsx`**

- It takes the props `{ knowledgeBaseIds: string[]; onCreated: (dataset: Dataset) => void }`.
- It is a `<form>` with: Name (required, `maxLength={120}`), Description (textarea, `maxLength={2000}`), `KnowledgeBasePicker`, and the submit button "Create dataset".
- On submit, it calls `createDataset({ name: name.trim(), description: description.trim(), knowledge_base_ids: [...selected], cases: [] })`. On failure, it shows `<Alert>`. On success, it calls `onCreated(dataset)`.
- Name the constants `DATASET_NAME_MAXIMUM_LENGTH = 120` and `DATASET_DESCRIPTION_MAXIMUM_LENGTH = 2000` at module top.

**`DatasetImportButton.tsx`**

- It is a hidden `<input type="file" accept="application/json,.json">` and a `btn btn-quiet` labeled "Import JSON".
- On change, it calls `readDatasetFile(file)`. A not-ok result shows `<Alert>`. An ok result calls `importDataset(datasetFile)`. Success calls `onImported(dataset)`. A failure shows `messageOf(error, 'Could not import the dataset.')`.
- After each attempt, it resets `input.value = ''`.

**`KnowledgeBasePicker.tsx`**

```tsx
interface KnowledgeBasePickerProps {
	knowledgeBaseIds: string[];
	selectedKnowledgeBaseIds: ReadonlySet<string>;
	disabled?: boolean;
	onToggle: (knowledgeBaseId: string, isSelected: boolean) => void;
}
```

- It renders one `OptionCheckbox` per KB (`title={knowledgeBaseId}`).
- Assigned KBs that are not on disk (`selectedKnowledgeBaseIds` minus `knowledgeBaseIds`) are rendered too, with `meta="not found on disk"`, so the user can unassign them.
- It shows `<p className="hint">No knowledge bases found.</p>` when both lists are empty.

**`DatasetEditor.tsx`**

- It takes the props `{ datasetId: string; knowledgeBaseIds: string[]; onClose: () => void }` and uses `useDataset(datasetId)`.
- Its layout, top to bottom:
  1. `btn btn-quiet` "Back to datasets" (`onClose`).
  2. **Details block.** Name input + description textarea, prefilled. "Save details" is enabled only when a value changed and calls `saveDetails({ name, description })`. A badge shows "Seed file" when `source === 'seed'`, and the hint says "Edits are kept; the seed file only adds this dataset when it is missing."
  3. **Knowledge bases block.** `KnowledgeBasePicker`. On toggle, it computes the next id list and calls `assignKnowledgeBases(next)`. The picker is disabled while the request is pending.
  4. **Cases block.**
     - The title is "Cases" with `formatInt(dataset.cases.length)`.
     - A category `<select>` lists "All categories" plus `categoriesOf(dataset.cases)`.
     - A `table.scoreboard` has the columns Question, Expected answer, Category, Source paths and actions. The actions are "Edit", which toggles an inline `DatasetCaseForm` row, and "Delete", with the two-click confirmation.
     - Under the table is `DatasetCaseForm` in "add" mode.
  5. **Footer actions.**
     - "Export JSON" calls `exportDataset(datasetId)` and then `downloadDatasetFile(file, `${dataset.dataset_id}.json`)`.
     - "Delete dataset" has the two-click confirmation. It calls `deleteDataset(datasetId)`, then `onClose()`.
- The hint under the cases block says: "Expected source paths are relative to the knowledge base folder, for example policies/paid-time-off-policy.md. Paths that a knowledge base does not have are skipped when an experiment runs on it."

**`DatasetCaseForm.tsx`**

- It takes the props `{ initialCase?: DatasetCase; submitLabel: string; onSubmit: (draft: DatasetCaseDraft) => Promise<DatasetMutationOutcome>; onCancel?: () => void }`.
- Its fields are Question (textarea, required), Expected answer (textarea, required), Category (input, optional, `maxLength={80}`) and Expected source paths (textarea, one per line; `parseSourcePaths` / `formatSourcePaths`).
- It builds the draft as `{ question: question.trim(), expected_answer: expectedAnswer.trim(), category: category.trim() || null, expected_source_paths: parseSourcePaths(sourcePaths) }`. It is used both for add (`addCase`) and edit (`saveCase(case_id, draft)`). The full draft is a valid `DatasetCasePatch`, and `category: null` clears the category.
- On `ok`, it clears the fields in add mode or closes in edit mode. On a not-ok result, it shows `<Alert>`.

**`chunking/KnowledgeBaseDatasets.tsx`**

```tsx
interface KnowledgeBaseDatasetsProps {
	knowledgeBaseIds: string[];
}

export function KnowledgeBaseDatasets({ knowledgeBaseIds }: KnowledgeBaseDatasetsProps) {
	const datasets = useDatasets();
	const [pendingDatasetId, setPendingDatasetId] = useState<string | null>(null);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const toggleAssignment = async (dataset: DatasetSummary, knowledgeBaseId: string, isAssigned: boolean) => {
		const nextKnowledgeBaseIds = isAssigned
			? [...dataset.knowledge_base_ids, knowledgeBaseId]
			: dataset.knowledge_base_ids.filter((assignedId) => assignedId !== knowledgeBaseId);
		setPendingDatasetId(dataset.dataset_id);
		setFailureMessage(null);
		try {
			await assignDatasetKnowledgeBases(dataset.dataset_id, nextKnowledgeBaseIds);
			await datasets.refresh();
		} catch (error) {
			setFailureMessage(messageOf(error, 'Could not change the assignment.'));
		} finally {
			setPendingDatasetId(null);
		}
	};
	...
}
```

- It renders a `<section className="block" aria-labelledby="knowledge-base-datasets-title">` with the panel title "Datasets" and this hint: "Assign datasets to a knowledge base to run them in Experiments. Manage questions in Datasets."
- For each KB, it renders a sub-block (`h3.block-title` = KB id) with one `OptionCheckbox` per dataset:
  - `title`: the dataset name
  - `meta`: `${formatInt(case_count)} cases`
  - `checked`: `knowledge_base_ids.includes(kbId)`
  - `disabled`: `pendingDatasetId === dataset.dataset_id`
- When there are no datasets, it shows "No datasets yet." and links to the Datasets section through a prop `onShowDatasets`. The prop is optional: if it is absent, show the text only.
- In `ChunkingSection.tsx`, render it right after the "Indexes" `<section>` with `knowledgeBaseIds={knowledgeBaseList.map((knowledgeBase) => knowledgeBase.id)}`.

### `App.tsx`

```tsx
datasets: (
	<SideNote title="Datasets">
		A dataset is a list of questions with expected answers. Assign it to one or more knowledge bases here or in
		Knowledge bases, then compare architectures on it in Experiments.
	</SideNote>
),
```

The render line becomes `{section === 'datasets' && <DatasetsSection knowledgeBases={backend.knowledgeBases} />}`.

### Infrastructure copy text

In `InfrastructureKindBlock.tsx:42`, the text becomes: `` `Copy finished · ${databaseCopy.executions_copied} runs, ${databaseCopy.datasets_copied} datasets, ${databaseCopy.experiments_copied} experiments` ``.

## Dependencies

- Module 04 (the backend `/datasets` API) and module 06 (renamed web names).
- Existing: `messageOf`, `request` and `formatInt` / `formatDateTime` from `lib/api.ts` / `lib/format.ts`. Also `OptionCheckbox`, `Alert` and `KnowledgeBasesState` (`hooks/schemas.ts`).

## Integration Notes

- Module 08 reuses `useDatasets(knowledgeBaseId)` to list the datasets assigned to the KB chosen in the experiment form, and `DatasetSummary.case_count` to disable empty datasets.
- `DatasetsSection` stays mounted only while `section === 'datasets'`, as today, so its state resets when the user leaves the section. This is intended.
