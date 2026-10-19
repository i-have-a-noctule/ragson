import { useEffect, useRef, useState } from 'react';
import { listConnectionModels } from '@/lib/api';
import {
	type ConnectionModelOption,
	LOCAL_CONNECTION_ID,
	type ProviderCapability,
	type ProviderConnectionView,
} from '@/lib/providers/schemas';

const SEARCHABLE_CAPABILITIES: ProviderCapability[] = ['llm', 'embedding', 'decision'];

export type ConnectionCatalogsState =
	| { status: 'idle' }
	| { status: 'loading' }
	| { status: 'ready'; options: ConnectionModelOption[]; unreachableConnections: string[] };

interface CatalogRequest {
	connection: ProviderConnectionView;
	capability: ProviderCapability;
}

function catalogRequests(connections: ProviderConnectionView[]): CatalogRequest[] {
	return connections
		.filter((connection) => connection.connection_id !== LOCAL_CONNECTION_ID)
		.flatMap((connection) =>
			SEARCHABLE_CAPABILITIES.filter((capability) => connection.enabled_capabilities.includes(capability)).map(
				(capability) => ({ connection, capability }),
			),
		);
}

async function loadCatalogs(requests: CatalogRequest[]): Promise<ConnectionCatalogsState> {
	const outcomes = await Promise.allSettled(
		requests.map(({ connection, capability }) => listConnectionModels(connection.connection_id, capability, false)),
	);
	const options: ConnectionModelOption[] = [];
	const unreachableConnections = new Set<string>();
	outcomes.forEach((outcome, requestIndex) => {
		const { connection } = requests[requestIndex];
		if (outcome.status === 'rejected') {
			unreachableConnections.add(connection.display_name);
			return;
		}
		options.push(...outcome.value.map((option) => ({ connectionId: connection.connection_id, option })));
	});
	return { status: 'ready', options, unreachableConnections: [...unreachableConnections] };
}

export function useConnectionCatalogs(connections: ProviderConnectionView[], isSearching: boolean): ConnectionCatalogsState {
	const [state, setState] = useState<ConnectionCatalogsState>({ status: 'idle' });
	const loadedConnectionIdsKey = useRef<string | null>(null);
	const connectionIdsKey = connections.map((connection) => connection.connection_id).join('\n');

	useEffect(() => {
		const isAlreadyLoaded = loadedConnectionIdsKey.current === connectionIdsKey;
		if (!isSearching || isAlreadyLoaded) return;
		loadedConnectionIdsKey.current = connectionIdsKey;
		setState({ status: 'loading' });
		void loadCatalogs(catalogRequests(connections)).then((loadedState) => {
			if (loadedConnectionIdsKey.current === connectionIdsKey) setState(loadedState);
		});
	}, [isSearching, connectionIdsKey, connections]);

	return state;
}
