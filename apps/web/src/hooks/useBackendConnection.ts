import { useCallback, useEffect, useState } from 'react';
import { getHealth, listKnowledgeBases, messageOf } from '@/lib/api';
import type { BackendHealth, KnowledgeBasesState } from './schemas';

const CHECKING: BackendHealth = { state: 'checking', text: 'Checking backend' };

async function readHealth(): Promise<BackendHealth> {
	try {
		const backendHealth = await getHealth();
		if (backendHealth.status === 'ok') return { state: 'ok', text: 'Backend connected' };
		const unreachableStores = [
			backendHealth.vector_store === false && 'Vector store',
			backendHealth.database === false && 'App database',
			backendHealth.graph_store === false && 'Graph store',
		].filter(Boolean);
		return { state: 'degraded', text: `${unreachableStores.join(' and ')} unreachable` };
	} catch {
		return { state: 'down', text: 'Backend unreachable' };
	}
}

async function readKnowledgeBases(): Promise<KnowledgeBasesState> {
	try {
		return { status: 'ready', knowledgeBases: await listKnowledgeBases() };
	} catch (error) {
		return { status: 'failed', message: messageOf(error, 'Could not load knowledge bases.') };
	}
}

export function useBackendConnection() {
	const [health, setHealth] = useState<BackendHealth>(CHECKING);
	const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBasesState>({ status: 'loading' });

	const connect = useCallback(() => {
		setHealth(CHECKING);
		setKnowledgeBases({ status: 'loading' });
		void readHealth().then(setHealth);
		void readKnowledgeBases().then(setKnowledgeBases);
	}, []);

	useEffect(connect, [connect]);

	return { health, knowledgeBases, connect };
}
