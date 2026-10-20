import type {
	IndexCatalog,
	KnowledgeBaseInfo,
	SelectableIndex,
} from "@/features/knowledge-bases";
import { selectableIndexes } from "@/features/knowledge-bases";
import type {
	StrategyName,
	UnavailableStrategies,
} from "@/features/strategies";
import {
	chosenIndexIdsOf,
	chosenStrategiesOf,
	type PlaygroundSearch,
} from "./playground-search";

export interface PlaygroundChoices {
	selectedKnowledgeBaseIds: string[];
	selectedStrategies: ReadonlySet<StrategyName>;
	indexes: SelectableIndex[];
	selectedIndexIds: string[];
	runCount: number;
}

export function playgroundChoicesOf(
	search: PlaygroundSearch,
	knowledgeBases: KnowledgeBaseInfo[],
	catalog: IndexCatalog,
	unavailableStrategies: UnavailableStrategies,
): PlaygroundChoices {
	const skipped = new Set(search.skippedKnowledgeBases ?? []);
	const selectedKnowledgeBaseIds = knowledgeBases
		.filter(
			(knowledgeBase) =>
				knowledgeBase.ingested && !skipped.has(knowledgeBase.id),
		)
		.map((knowledgeBase) => knowledgeBase.id);
	const selectedStrategies = new Set(
		[...chosenStrategiesOf(search)].filter(
			(strategy) => !unavailableStrategies.has(strategy),
		),
	);
	const indexes = selectableIndexes(catalog, selectedKnowledgeBaseIds);
	const chosenIndexIds = chosenIndexIdsOf(search);
	const selectedIndexIds = indexes
		.map((index) => index.indexId)
		.filter((indexId) => chosenIndexIds.has(indexId));
	return {
		selectedKnowledgeBaseIds,
		selectedStrategies,
		indexes,
		selectedIndexIds,
		runCount: selectedStrategies.size * selectedIndexIds.length,
	};
}
