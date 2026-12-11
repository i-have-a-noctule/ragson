import type { IndexInfo } from "@/features/knowledge-bases";
import type { ProviderSelection } from "@/features/providers";
import type { ContenderDraft } from "./contender-draft";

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
	vectorStoreConnectionId: string;
	vectorStoreName: string;
	inDefaultVectorStore: boolean;
	chunks: number;
	/** The embedding the contender sends: null keeps the shared model, undefined means no connection serves it. */
	embedding: ProviderSelection | null | undefined;
}

export const indexChoiceValue = (
	indexId: string,
	embeddingModel: string,
	vectorStoreConnectionId: string,
) => JSON.stringify([embeddingModel, indexId, vectorStoreConnectionId]);

export const indexChoiceLabel = (
	indexId: string,
	embeddingModel: string,
	vectorStoreName: string,
) => [indexId, embeddingModel, vectorStoreName].join(" · ");

/** The embedding model a contender searches with: its own pick, else the shared one. */
export const contenderEmbeddingModel = (
	contender: ContenderDraft,
	sharedEmbedding: ProviderSelection | null,
): string | null =>
	contender.embeddingModel?.model.trim() || sharedEmbedding?.model || null;

function embeddingSelectionFor(
	embeddingModel: string,
	providerType: string | null | undefined,
	sharedEmbedding: ProviderSelection | null,
	connections: readonly EmbeddingConnection[],
): ProviderSelection | null | undefined {
	if (embeddingModel === sharedEmbedding?.model) return null;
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
						vectorStoreConnectionId: index.vector_store_connection_id,
						vectorStoreName: index.vector_store_name,
						inDefaultVectorStore: index.in_default_vector_store,
						chunks: index.chunks,
						embedding: embeddingSelectionFor(
							index.embedding_model,
							index.embedding_provider_type,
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

/** The choice a contender holds: no store of its own means the default vector store. */
export function contenderIndexValue(
	contender: ContenderDraft,
	embeddingModel: string,
	choices: readonly ContenderIndexChoice[],
): string {
	const defaultStoreId =
		choices.find((choice) => choice.inDefaultVectorStore)
			?.vectorStoreConnectionId ?? "";
	return indexChoiceValue(
		contender.indexId,
		embeddingModel,
		contender.vectorStore?.connectionId ?? defaultStoreId,
	);
}

export const withIndexChoice = (
	contender: ContenderDraft,
	choice: ContenderIndexChoice,
): ContenderDraft => ({
	...contender,
	indexId: choice.indexId,
	embeddingModel: choice.embedding ?? null,
	vectorStore: choice.inDefaultVectorStore
		? null
		: {
				connectionId: choice.vectorStoreConnectionId,
				name: choice.vectorStoreName,
			},
});
