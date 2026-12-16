import { type CodingAgentFact, codingAgentPrompt } from "@/features/mcp";
import type { EntityGraphSearch } from "./entity-graph";

/** The four values that name the index are facts, so the agent asks nothing before it reads the chunks. */
export const entityGraphPrompt = ({
	knowledgeBaseId,
	indexId,
	embeddingModel,
	vectorStoreConnectionId,
}: EntityGraphSearch): string => {
	const facts: CodingAgentFact[] = [
		{ label: "Knowledge base", value: knowledgeBaseId },
		{ label: "Index", value: indexId },
	];
	if (embeddingModel)
		facts.push({ label: "Embedding model", value: embeddingModel });
	if (vectorStoreConnectionId)
		facts.push({ label: "Vector store", value: vectorStoreConnectionId });
	return codingAgentPrompt({
		action: "build-entity-graph",
		facts,
		openDecisions: [],
	});
};
