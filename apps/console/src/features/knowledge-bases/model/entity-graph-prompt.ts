import type { EntityGraphSearch } from "./entity-graph";

/** The skill of apps/cli, with the four values that name the index, so the agent asks nothing. */
export const entityGraphPrompt = ({
	knowledgeBaseId,
	indexId,
	embeddingModel,
	vectorStoreConnectionId,
}: EntityGraphSearch): string =>
	[
		`Use the build-entity-graph skill of Ragson on the index "${indexId}" of the knowledge base "${knowledgeBaseId}"`,
		embeddingModel && `with the embedding model "${embeddingModel}"`,
		vectorStoreConnectionId &&
			`in the vector store "${vectorStoreConnectionId}"`,
	]
		.filter(Boolean)
		.join(", ")
		.concat(".");
