import { describeIndex } from "./chunkers";
import type {
	IndexCatalog,
	IndexInfo,
	IndexReference,
	SelectableIndex,
} from "./knowledge-base-types";

export const EMPTY_INDEX_CATALOG: IndexCatalog = {
	knowledgeBaseIds: [],
	indexesByKnowledgeBase: new Map(),
	loadErrorsByKnowledgeBase: new Map(),
};

export const indexesOf = (catalog: IndexCatalog, knowledgeBaseId: string) =>
	catalog.indexesByKnowledgeBase.get(knowledgeBaseId) ?? [];

export const isAnyIndexBuilding = (catalog: IndexCatalog) =>
	[...catalog.indexesByKnowledgeBase.values()].some((indexes) =>
		indexes.some((index) => index.status === "building"),
	);

function readyIndexIn(
	catalog: IndexCatalog,
	knowledgeBaseId: string,
	indexId: string,
): IndexInfo | undefined {
	return indexesOf(catalog, knowledgeBaseId).find(
		(index) => index.index_id === indexId && index.status === "ready",
	);
}

export function selectableIndexes(
	catalog: IndexCatalog,
	knowledgeBaseIds: string[],
): SelectableIndex[] {
	if (knowledgeBaseIds.length === 0) return [];
	const [firstKnowledgeBaseId, ...otherKnowledgeBaseIds] = knowledgeBaseIds;
	return indexesOf(catalog, firstKnowledgeBaseId)
		.filter((index) => index.status === "ready")
		.filter((index) =>
			otherKnowledgeBaseIds.every((knowledgeBaseId) =>
				readyIndexIn(catalog, knowledgeBaseId, index.index_id),
			),
		)
		.map((index) => ({
			indexId: index.index_id,
			description: describeIndex(index),
			chunksByKnowledgeBase: new Map(
				knowledgeBaseIds.map((knowledgeBaseId) => [
					knowledgeBaseId,
					readyIndexIn(catalog, knowledgeBaseId, index.index_id)?.chunks ?? 0,
				]),
			),
		}));
}

export function indexDescriptionsFor(
	catalog: IndexCatalog,
	knowledgeBaseIds: string[],
): Record<string, string> {
	const indexes = selectableIndexes(catalog, knowledgeBaseIds);
	return Object.fromEntries(
		indexes.map((index) => [index.indexId, index.description]),
	);
}

/** One index: the same index id can exist once per embedding model and vector store. Mirrors the server's batch delete record id. */
export const indexRowKey = (index: IndexInfo) =>
	`${index.embedding_model ?? ""}#${index.index_id}@${index.vector_store_connection_id}`;

export const indexReferenceOf = (index: IndexInfo): IndexReference => ({
	index_id: index.index_id,
	embedding_model: index.embedding_model ?? "",
	vector_store_connection_id: index.vector_store_connection_id,
});

/** The one default index of the knowledge base, in whichever store and with whichever model. */
export const isCurrentDefault = (index: IndexInfo) => index.is_default;

/** The default index when it lives in the active vector store, the only store a build can replace it in. */
export const defaultIndexOfActiveStore = (indexes: readonly IndexInfo[]) =>
	indexes.find((index) => index.is_default && index.in_default_vector_store);

export const canMakeDefault = (index: IndexInfo) =>
	!index.is_default && index.status === "ready";

/** Ready indexes but none is the default: searches that name no index have nothing to search. */
export const lacksDefaultIndex = (indexes: readonly IndexInfo[]) =>
	indexes.some((index) => index.status === "ready") &&
	!indexes.some((index) => index.is_default && index.status === "ready");

/** What the default index drawer lists: every ready index, in every store and with every model. */
export const defaultIndexChoices = (indexes: readonly IndexInfo[]) =>
	indexes
		.filter((index) => index.status === "ready")
		.sort(
			(first, second) => Number(second.is_default) - Number(first.is_default),
		);

export const readyIndexCount = (indexes: readonly IndexInfo[]) =>
	indexes.filter((index) => index.status === "ready").length;
