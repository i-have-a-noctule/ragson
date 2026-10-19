import { useCallback, useEffect, useState } from 'react';
import {
	addDatasetCase,
	assignDatasetKnowledgeBases,
	deleteDatasetCase,
	getDataset,
	messageOf,
	updateDataset,
	updateDatasetCase,
} from '@/lib/api';
import type {
	Dataset,
	DatasetCaseDraft,
	DatasetCasePatch,
	DatasetMutationOutcome,
	DatasetPatch,
} from '@/lib/datasets/schemas';

export type DatasetState =
	| { status: 'loading' }
	| { status: 'ready'; dataset: Dataset }
	| { status: 'failed'; message: string };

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
