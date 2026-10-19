import { useCallback, useEffect, useState } from 'react';
import { listLocalModels, messageOf } from '@/lib/api';
import type { LocalModelInfo } from '@/lib/providers/schemas';

const DOWNLOAD_POLL_INTERVAL_MS = 1000;

export type LocalModelsState =
	| { status: 'loading' }
	| { status: 'ready'; models: LocalModelInfo[] }
	| { status: 'failed'; message: string };

export function useLocalModels() {
	const [state, setState] = useState<LocalModelsState>({ status: 'loading' });

	const refresh = useCallback(async () => {
		try {
			setState({ status: 'ready', models: await listLocalModels() });
		} catch (error) {
			setState({ status: 'failed', message: messageOf(error, 'Could not load local models.') });
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	const isDownloading = state.status === 'ready' && state.models.some((model) => model.state === 'downloading');
	useEffect(() => {
		if (!isDownloading) return;
		const pollTimer = window.setTimeout(() => void refresh(), DOWNLOAD_POLL_INTERVAL_MS);
		return () => window.clearTimeout(pollTimer);
	}, [state, isDownloading, refresh]);

	return { state, refresh };
}
