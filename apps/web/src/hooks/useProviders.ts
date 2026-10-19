import { useCallback, useEffect, useState } from 'react';
import { getProviderCatalog, getRoleDefaults, listProviderConnections, messageOf } from '@/lib/api';
import type { ProviderCatalogResponse, ProviderConnectionView, RoleDefaultsView } from '@/lib/providers/schemas';

const BACKGROUND_TEST_POLL_INTERVAL_MS = 2000;
const BACKGROUND_TEST_WINDOW_MS = 30_000;

export type ProvidersState =
	| { status: 'loading' }
	| {
			status: 'ready';
			catalog: ProviderCatalogResponse;
			connections: ProviderConnectionView[];
			defaults: RoleDefaultsView;
	  }
	| { status: 'failed'; message: string };

function isAwaitingBackgroundTest(connection: ProviderConnectionView, now: number): boolean {
	if (connection.status.state !== 'unverified' || !connection.updated_at) return false;
	return now - Date.parse(connection.updated_at) < BACKGROUND_TEST_WINDOW_MS;
}

export function useProviders() {
	const [state, setState] = useState<ProvidersState>({ status: 'loading' });

	const refresh = useCallback(async () => {
		try {
			const [catalog, connections, defaults] = await Promise.all([
				getProviderCatalog(),
				listProviderConnections(),
				getRoleDefaults(),
			]);
			setState({ status: 'ready', catalog, connections, defaults });
		} catch (error) {
			setState({ status: 'failed', message: messageOf(error, 'Could not load providers.') });
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	const isPolling =
		state.status === 'ready' &&
		state.connections.some((connection) => isAwaitingBackgroundTest(connection, Date.now()));
	useEffect(() => {
		if (!isPolling) return;
		const pollTimer = window.setTimeout(() => void refresh(), BACKGROUND_TEST_POLL_INTERVAL_MS);
		return () => window.clearTimeout(pollTimer);
	}, [state, isPolling, refresh]);

	return { state, refresh };
}
