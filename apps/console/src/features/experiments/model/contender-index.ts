import {
	DEFAULT_INDEX_ID,
	type EntityGraphStatus,
	type IndexInfo,
	type IndexOptionCatalog,
	type IndexOptions,
} from "@/features/knowledge-bases";
import type { ProviderSelection } from "@/features/providers";
import { type ContenderDraft, changesIndex } from "./contender-draft";
import {
	RESCORE_PARAMETER,
	type RescoreControl,
	rescoreControlOf,
} from "./rescore-setting";

interface EmbeddingConnection {
	connection_id: string;
	provider_type: string;
	enabled_capabilities: readonly string[];
}

/**
 * One ready index of the knowledge base with the embedding model it was built with and the vector
 * store that holds it: an index is searched only with its own model in its own store, so a
 * contender picks all three as one value.
 */
export interface ContenderIndexChoice {
	value: string;
	indexId: string;
	embeddingModel: string;
	embeddingProviderType: string | null;
	vectorStoreConnectionId: string;
	vectorStoreName: string;
	vectorStoreType: IndexInfo["vector_store_type"];
	chunking: IndexInfo["chunking"];
	options: IndexOptions;
	embeddingDimensions: number | null;
	rescore: RescoreControl;
	inDefaultVectorStore: boolean;
	/** The default index of the knowledge base, which a contender that picks no index searches. */
	isDefault: boolean;
	chunks: number;
	entityGraphStatus: EntityGraphStatus;
	/** The embedding the contender sends: null keeps the shared model, undefined means no connection serves it. */
	embedding: ProviderSelection | null | undefined;
}

export const indexChoiceValue = (
	indexId: string,
	embeddingModel: string,
	vectorStoreConnectionId: string,
) => JSON.stringify([embeddingModel, indexId, vectorStoreConnectionId]);

/** The embedding model a contender searches with: its own pick, else the shared one. */
export const contenderEmbeddingModel = (
	contender: ContenderDraft,
	sharedEmbedding: ProviderSelection | null,
): string | null =>
	contender.embeddingModel?.model.trim() || sharedEmbedding?.model || null;

/**
 * A `default` index that is not the default of the knowledge base names its model even when it is
 * the shared one: with no embedding the server would search the default index instead.
 */
function embeddingSelectionFor(
	index: IndexInfo,
	embeddingModel: string,
	sharedEmbedding: ProviderSelection | null,
	connections: readonly EmbeddingConnection[],
): ProviderSelection | null | undefined {
	const isOtherDefault =
		index.index_id === DEFAULT_INDEX_ID && !index.is_default;
	if (embeddingModel === sharedEmbedding?.model && !isOtherDefault) return null;
	const providerType = index.embedding_provider_type;
	const candidates = connections.filter(
		(connection) =>
			connection.provider_type === providerType &&
			connection.enabled_capabilities.includes("embedding"),
	);
	const connection =
		candidates.find(
			(candidate) => candidate.connection_id === sharedEmbedding?.connection_id,
		) ?? candidates[0];
	return connection
		? { connection_id: connection.connection_id, model: embeddingModel }
		: undefined;
}

/** The ready indexes a contender can search, those of the shared embedding model first. */
export function contenderIndexChoices(
	indexes: readonly IndexInfo[],
	sharedEmbedding: ProviderSelection | null,
	connections: readonly EmbeddingConnection[],
	optionCatalog?: IndexOptionCatalog,
): ContenderIndexChoice[] {
	const choices = indexes.flatMap((index) =>
		index.status === "ready" && index.embedding_model
			? [
					{
						value: indexChoiceValue(
							index.index_id,
							index.embedding_model,
							index.vector_store_connection_id,
						),
						indexId: index.index_id,
						embeddingModel: index.embedding_model,
						embeddingProviderType: index.embedding_provider_type ?? null,
						vectorStoreConnectionId: index.vector_store_connection_id,
						vectorStoreName: index.vector_store_name,
						vectorStoreType: index.vector_store_type,
						chunking: index.chunking ?? null,
						options: index.options,
						embeddingDimensions: index.embedding_dimensions ?? null,
						rescore: rescoreControlOf(index, optionCatalog),
						inDefaultVectorStore: index.in_default_vector_store,
						isDefault: index.is_default,
						chunks: index.chunks,
						entityGraphStatus: index.entity_graph?.status ?? "not_built",
						embedding: embeddingSelectionFor(
							index,
							index.embedding_model,
							sharedEmbedding,
							connections,
						),
					},
				]
			: [],
	);
	const isShared = (choice: ContenderIndexChoice) =>
		choice.embeddingModel === sharedEmbedding?.model;
	return [
		...choices.filter(isShared),
		...choices.filter((choice) => !isShared(choice)),
	];
}

/**
 * The choice a contender holds: no index of its own means the default index of the knowledge
 * base, whatever its model and store; no store of its own means the default vector store.
 */
export function contenderIndexValue(
	contender: ContenderDraft,
	embeddingModel: string,
	choices: readonly ContenderIndexChoice[],
): string {
	const defaultChoice = choices.find((choice) => choice.isDefault);
	if (defaultChoice && !changesIndex(contender)) return defaultChoice.value;
	const defaultStoreId =
		choices.find((choice) => choice.inDefaultVectorStore)
			?.vectorStoreConnectionId ?? "";
	return indexChoiceValue(
		contender.indexId,
		embeddingModel,
		contender.vectorStore?.connectionId ?? defaultStoreId,
	);
}

/** The server refuses rescore off in a store that always rescores, and a float32 index has none. */
function withoutRescoreChoice(contender: ContenderDraft): ContenderDraft {
	const { [RESCORE_PARAMETER]: _rescore, ...parameters } = contender.parameters;
	return { ...contender, parameters };
}

/** The default index goes back to no choice, so the server searches it with its own model and store. */
export function withIndexChoice(
	current: ContenderDraft,
	choice: ContenderIndexChoice,
): ContenderDraft {
	const contender =
		choice.rescore === "selectable" ? current : withoutRescoreChoice(current);
	return choice.isDefault
		? {
				...contender,
				indexId: DEFAULT_INDEX_ID,
				embeddingModel: null,
				vectorStore: null,
			}
		: {
				...contender,
				indexId: choice.indexId,
				embeddingModel: choice.embedding ?? null,
				vectorStore: choice.inDefaultVectorStore
					? null
					: {
							connectionId: choice.vectorStoreConnectionId,
							name: choice.vectorStoreName,
						},
			};
}
