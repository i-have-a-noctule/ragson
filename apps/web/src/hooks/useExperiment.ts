import { useCallback, useEffect, useState } from 'react';
import { getExperiment, messageOf } from '@/lib/api';
import type { Experiment } from '@/lib/experiments/schemas';
import { isExperimentActive } from '@/lib/experiments/status';

const EXPERIMENT_POLL_INTERVAL_MS = 2000;

export type ExperimentState =
	| { status: 'loading' }
	| { status: 'ready'; experiment: Experiment }
	| { status: 'failed'; message: string };

export function useExperiment(experimentId: string) {
	const [state, setState] = useState<ExperimentState>({ status: 'loading' });
	const [pollFailureCount, setPollFailureCount] = useState(0);

	const reload = useCallback(async () => {
		try {
			setState({ status: 'ready', experiment: await getExperiment(experimentId) });
		} catch (error) {
			setState({ status: 'failed', message: messageOf(error, 'Could not load this experiment.') });
		}
	}, [experimentId]);

	const poll = useCallback(async () => {
		try {
			setState({ status: 'ready', experiment: await getExperiment(experimentId) });
		} catch {
			setPollFailureCount((failureCount) => failureCount + 1);
		}
	}, [experimentId]);

	useEffect(() => {
		setState({ status: 'loading' });
		void reload();
	}, [reload]);

	const isActive = state.status === 'ready' && isExperimentActive(state.experiment.status);
	useEffect(() => {
		if (!isActive) return;
		const pollTimer = window.setTimeout(() => void poll(), EXPERIMENT_POLL_INTERVAL_MS);
		return () => window.clearTimeout(pollTimer);
	}, [state, pollFailureCount, isActive, poll]);

	return { state, reload };
}
