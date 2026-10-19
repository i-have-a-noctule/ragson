import { useCallback, useRef, useState } from 'react';
import { listConnectionModels, messageOf } from '@/lib/api';
import type { ProviderCapability, ProviderModelOption } from '@/lib/providers/schemas';

export type ConnectionModelsState =
	| { status: 'idle' }
	| { status: 'loading' }
	| { status: 'ready'; options: ProviderModelOption[] }
	| { status: 'failed'; message: string };

const modelsRequestKey = (connectionId: string, capability: ProviderCapability, live: boolean) =>
	`${connectionId}\n${capability}\n${live}`;

export function useConnectionModels() {
	const [state, setState] = useState<ConnectionModelsState>({ status: 'idle' });
	const loadedOptions = useRef(new Map<string, ProviderModelOption[]>());
	const latestRequestKey = useRef<string | null>(null);

	const load = useCallback(async (connectionId: string, capability: ProviderCapability, live: boolean) => {
		const requestKey = modelsRequestKey(connectionId, capability, live);
		latestRequestKey.current = requestKey;
		const cachedOptions = loadedOptions.current.get(requestKey);
		if (cachedOptions) {
			setState({ status: 'ready', options: cachedOptions });
			return;
		}
		setState({ status: 'loading' });
		try {
			const options = await listConnectionModels(connectionId, capability, live);
			loadedOptions.current.set(requestKey, options);
			if (latestRequestKey.current === requestKey) setState({ status: 'ready', options });
		} catch (error) {
			if (latestRequestKey.current === requestKey) setState({ status: 'failed', message: messageOf(error, 'Could not load models.') });
		}
	}, []);

	return { state, load };
}
