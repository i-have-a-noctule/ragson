import { useCallback, useEffect, useState } from 'react';
import {
	getDatabaseCopyStatus,
	getInfrastructureCatalog,
	getInfrastructureDefaults,
	listInfrastructureConnections,
	messageOf,
} from '@/lib/api';
import type {
	DatabaseCopyStatus,
	InfrastructureCatalogResponse,
	InfrastructureConnectionView,
	InfrastructureDefaultsView,
} from '@/lib/infrastructure/schemas';

const BACKGROUND_WORK_POLL_INTERVAL_MS = 2000;
const BACKGROUND_TEST_WINDOW_MS = 30_000;

export type InfrastructureState =
	| { status: 'loading' }
	| {
			status: 'ready';
			catalog: InfrastructureCatalogResponse;
			connections: InfrastructureConnectionView[];
			defaults: InfrastructureDefaultsView;
			databaseCopy: DatabaseCopyStatus | null;
	  }
	| { status: 'failed'; message: string };

function isAwaitingBackgroundTest(connection: InfrastructureConnectionView, now: number): boolean {
	if (connection.status.state !== 'unverified' || !connection.updated_at) return false;
	return now - Date.parse(connection.updated_at) < BACKGROUND_TEST_WINDOW_MS;
}

function hasBackgroundWork(state: InfrastructureState): boolean {
	if (state.status !== 'ready') return false;
	const isCopyRunning = state.databaseCopy?.state === 'running';
	const now = Date.now();
	return isCopyRunning || state.connections.some((connection) => isAwaitingBackgroundTest(connection, now));
}

export function useInfrastructure() {
	const [state, setState] = useState<InfrastructureState>({ status: 'loading' });

	const refresh = useCallback(async () => {
		try {
			const [catalog, connections, defaults, databaseCopy] = await Promise.all([
				getInfrastructureCatalog(),
				listInfrastructureConnections(),
				getInfrastructureDefaults(),
				getDatabaseCopyStatus(),
			]);
			setState({ status: 'ready', catalog, connections, defaults, databaseCopy });
		} catch (error) {
			setState({ status: 'failed', message: messageOf(error, 'Could not load infrastructure.') });
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	const isPolling = hasBackgroundWork(state);
	useEffect(() => {
		if (!isPolling) return;
		const pollTimer = window.setTimeout(() => void refresh(), BACKGROUND_WORK_POLL_INTERVAL_MS);
		return () => window.clearTimeout(pollTimer);
	}, [state, isPolling, refresh]);

	return { state, refresh };
}
