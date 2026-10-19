import { useCallback, useEffect, useRef, useState } from 'react';
import { listIndexes, messageOf } from '@/lib/api';
import { EMPTY_INDEX_CATALOG, isAnyIndexBuilding } from '@/lib/indexes/catalog';
import type { IndexCatalog } from '@/lib/indexes/schemas';
import type { ProviderSelection } from '@/lib/providers/schemas';
import type { IndexInfo } from '@/lib/schemas';

const BUILD_POLL_INTERVAL_MS = 2000;

type IndexLoad = { knowledgeBaseId: string; indexes: IndexInfo[] } | { knowledgeBaseId: string; message: string };

async function loadIndexesOf(knowledgeBaseId: string, embedding: ProviderSelection | null): Promise<IndexLoad> {
	try {
		return { knowledgeBaseId, indexes: await listIndexes(knowledgeBaseId, embedding) };
	} catch (error) {
		return { knowledgeBaseId, message: messageOf(error, 'Could not load indexes.') };
	}
}

async function loadCatalog(knowledgeBaseIds: string[], embedding: ProviderSelection | null): Promise<IndexCatalog> {
	const loads = await Promise.all(knowledgeBaseIds.map((knowledgeBaseId) => loadIndexesOf(knowledgeBaseId, embedding)));
	const indexesByKnowledgeBase = new Map<string, IndexInfo[]>();
	const loadErrorsByKnowledgeBase = new Map<string, string>();
	for (const load of loads) {
		if ('indexes' in load) indexesByKnowledgeBase.set(load.knowledgeBaseId, load.indexes);
		else loadErrorsByKnowledgeBase.set(load.knowledgeBaseId, load.message);
	}
	return { knowledgeBaseIds, indexesByKnowledgeBase, loadErrorsByKnowledgeBase };
}

export function useIndexCatalog(knowledgeBaseIds: string[] | null, embedding: ProviderSelection | null = null) {
	const [catalog, setCatalog] = useState<IndexCatalog>(EMPTY_INDEX_CATALOG);
	const [isLoaded, setIsLoaded] = useState(false);
	const knowledgeBaseKey = knowledgeBaseIds?.join('\n') ?? null;
	const embeddingConnectionId = embedding?.connection_id ?? null;
	const embeddingModel = embedding?.model ?? null;
	const latestRequest = useRef(0);

	const refresh = useCallback(async () => {
		if (knowledgeBaseKey === null) return;
		const ids = knowledgeBaseKey ? knowledgeBaseKey.split('\n') : [];
		const embeddingSelection =
			embeddingConnectionId && embeddingModel ? { connection_id: embeddingConnectionId, model: embeddingModel } : null;
		latestRequest.current += 1;
		const requestNumber = latestRequest.current;
		const loadedCatalog = await loadCatalog(ids, embeddingSelection);
		if (requestNumber !== latestRequest.current) return;
		setCatalog(loadedCatalog);
		setIsLoaded(true);
	}, [knowledgeBaseKey, embeddingConnectionId, embeddingModel]);

	useEffect(() => {
		setIsLoaded(false);
		void refresh();
	}, [refresh]);

	const isBuilding = isAnyIndexBuilding(catalog);
	useEffect(() => {
		if (!isBuilding) return;
		const pollTimer = window.setTimeout(() => void refresh(), BUILD_POLL_INTERVAL_MS);
		return () => window.clearTimeout(pollTimer);
	}, [catalog, isBuilding, refresh]);

	return { catalog, isLoaded, refresh };
}
