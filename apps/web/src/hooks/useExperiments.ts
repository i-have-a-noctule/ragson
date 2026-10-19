import { useCallback, useEffect, useRef, useState } from 'react';
import { listExperiments, messageOf } from '@/lib/api';
import type { ExperimentSummary } from '@/lib/experiments/schemas';

export type ExperimentListState =
	| { status: 'loading' }
	| { status: 'ready'; experiments: ExperimentSummary[] }
	| { status: 'failed'; message: string };

export function useExperiments() {
	const [state, setState] = useState<ExperimentListState>({ status: 'loading' });
	const latestRequest = useRef(0);

	const refresh = useCallback(async () => {
		latestRequest.current += 1;
		const requestNumber = latestRequest.current;
		try {
			const experiments = await listExperiments();
			if (requestNumber === latestRequest.current) setState({ status: 'ready', experiments });
		} catch (error) {
			if (requestNumber === latestRequest.current) {
				setState({ status: 'failed', message: messageOf(error, 'Could not load experiments.') });
			}
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	return { state, refresh };
}
