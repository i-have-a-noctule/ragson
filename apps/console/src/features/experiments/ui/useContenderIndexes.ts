import { useQuery } from "@tanstack/react-query";
import {
	indexesOfEveryEmbeddingModelQueryOptions,
	useIndexOptionCatalog,
} from "@/features/knowledge-bases";
import type { ProviderSelection, ProvidersState } from "@/features/providers";
import type { ContenderDraft } from "../model/contender-draft";
import {
	type ContenderIndexChoice,
	contenderEmbeddingModel,
	contenderIndexChoices,
	contenderIndexValue,
} from "../model/contender-index";

export interface ContenderIndexes {
	choices: readonly ContenderIndexChoice[];
	isLoaded: boolean;
	/** The value of the index the contender holds, known or not. */
	indexValueOf: (contender: ContenderDraft) => string;
	/** The index the contender searches; null when it is not ready or not loaded. */
	currentOf: (contender: ContenderDraft) => ContenderIndexChoice | null;
}

/** The ready indexes of the knowledge base, and the one each contender searches. */
export function useContenderIndexes(
	knowledgeBaseId: string | null,
	sharedEmbedding: ProviderSelection | null,
	providers: ProvidersState,
): ContenderIndexes {
	const indexes = useQuery({
		...indexesOfEveryEmbeddingModelQueryOptions(knowledgeBaseId ?? ""),
		enabled: Boolean(knowledgeBaseId),
	});
	const optionCatalog = useIndexOptionCatalog().data;
	const choices = contenderIndexChoices(
		indexes.data ?? [],
		sharedEmbedding,
		providers.status === "ready" ? providers.connections : [],
		optionCatalog,
	);
	const indexValueOf = (contender: ContenderDraft) =>
		contenderIndexValue(
			contender,
			contenderEmbeddingModel(contender, sharedEmbedding) ?? "",
			choices,
		);
	return {
		choices,
		isLoaded: indexes.isSuccess,
		indexValueOf,
		currentOf: (contender) => {
			const value = indexValueOf(contender);
			return choices.find((choice) => choice.value === value) ?? null;
		},
	};
}
