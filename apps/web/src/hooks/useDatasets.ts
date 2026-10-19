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
