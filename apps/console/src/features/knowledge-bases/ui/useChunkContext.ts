import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
	localModelsQueryOptions,
	type ProviderSelection,
	useRoleDefault,
} from "@/features/providers";
import { lateChunkingProblem } from "../model/chunk-context";
import type { ChunkContextMode } from "../model/knowledge-base-types";

/** The model that writes the contexts: the default of its role in Models, else the LLM default. */
export function useContextModel(): string | null {
	const ownDefault = useRoleDefault("chunk_context_llm");
	const languageModel = useRoleDefault("llm");
	return (ownDefault ?? languageModel)?.model ?? null;
}

/** Why late chunking can not run with the chosen embedding model, or with the default one. */
export function useLateChunkingProblem(
	chosenEmbedding: ProviderSelection | null,
): string | null {
	const defaultEmbedding = useRoleDefault("embedding");
	const localModels = useQuery(localModelsQueryOptions()).data;
	return lateChunkingProblem(chosenEmbedding ?? defaultEmbedding, localModels);
}

export interface ChunkContextChoice {
	mode: ChunkContextMode;
	lateProblem: string | null;
	/** The user chose late chunking and then an embedding model that can not do it. */
	isLateTurnedOff: boolean;
	onChange: (mode: ChunkContextMode) => void;
}

export function useChunkContextChoice(
	chosenEmbedding: ProviderSelection | null,
): ChunkContextChoice {
	const [chosenMode, setChosenMode] = useState<ChunkContextMode>("none");
	const lateProblem = useLateChunkingProblem(chosenEmbedding);
	const isLateTurnedOff = chosenMode === "late" && lateProblem !== null;
	return {
		mode: isLateTurnedOff ? "none" : chosenMode,
		lateProblem,
		isLateTurnedOff,
		onChange: setChosenMode,
	};
}
