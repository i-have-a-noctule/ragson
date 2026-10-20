import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback } from "react";

import { useIndexCatalog, useKnowledgeBases } from "@/features/knowledge-bases";
import { useSettledEmbeddingSelection } from "@/features/providers";
import { useStrategyParameters } from "@/features/strategies";
import type { PlaygroundSearch } from "../model/playground-search";
import { playgroundChoicesOf } from "../model/playground-selection";

const NO_CHOICES: PlaygroundSearch = {};

export function usePlaygroundChoices() {
	// The context column renders beside the route, so on the first load it can run before the match exists.
	const search =
		useSearch({ from: "/playground", shouldThrow: false }) ?? NO_CHOICES;
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const embedding = useSettledEmbeddingSelection();
	const { catalog, isLoaded: isIndexCatalogLoaded } = useIndexCatalog(
		knowledgeBases.data?.map((knowledgeBase) => knowledgeBase.id),
		embedding,
	);
	const strategyParameters = useStrategyParameters();
	const choices = playgroundChoicesOf(
		search,
		knowledgeBases.data ?? [],
		catalog,
		strategyParameters.unavailableStrategies,
	);

	const updateSearch = useCallback(
		(change: Partial<PlaygroundSearch>) =>
			navigate({
				to: "/playground",
				search: (previous) => ({ ...previous, ...change }),
				replace: true,
			}),
		[navigate],
	);

	return {
		search,
		knowledgeBases,
		catalog,
		isIndexCatalogLoaded,
		choices,
		strategyParameters,
		updateSearch,
	};
}
