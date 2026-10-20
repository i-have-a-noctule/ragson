import { chosenProviders, missingModelMessage } from "@/features/providers";
import {
	comparedStrategies,
	type StrategyName,
	type StrategyParameterOverrides,
} from "@/features/strategies";
import type {
	ExperimentDraft,
	ExperimentRequestRead,
} from "./experiment-types";

export function readExperimentRequest(
	draft: ExperimentDraft,
	parameterOverridesFor: (
		strategies: StrategyName[],
	) => StrategyParameterOverrides,
): ExperimentRequestRead {
	const name = draft.name.trim();
	if (!name) return { ok: false, message: "Name the experiment first." };
	if (!draft.knowledgeBaseId) {
		return { ok: false, message: "Pick a knowledge base." };
	}
	if (!draft.datasetId) {
		return {
			ok: false,
			message: "Pick a dataset assigned to that knowledge base.",
		};
	}
	const strategies = comparedStrategies(
		draft.strategies,
		draft.unavailableStrategies,
	);
	if (strategies.length === 0) {
		return { ok: false, message: "Pick at least one architecture to compare." };
	}
	if (draft.indexIds.length === 0) {
		return { ok: false, message: "Pick at least one index to run against." };
	}
	const missingModel = missingModelMessage(draft.providers);
	if (missingModel) return { ok: false, message: missingModel };
	const isBaselineCompared =
		draft.baselineStrategy !== null &&
		strategies.includes(draft.baselineStrategy);
	return {
		ok: true,
		request: {
			name,
			dataset_id: draft.datasetId,
			knowledge_base_id: draft.knowledgeBaseId,
			strategies,
			index_ids: draft.indexIds,
			providers: chosenProviders(draft.providers),
			parameters: parameterOverridesFor(strategies),
			baseline_strategy: isBaselineCompared ? draft.baselineStrategy : null,
		},
	};
}
