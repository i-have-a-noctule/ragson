import {
	chosenProviders,
	missingModelMessage,
	type ProviderSelections,
} from "@/features/providers";
import type { StrategyParameterCatalog } from "@/features/strategies";
import {
	type ContenderDraft,
	contenderParameterErrors,
	contenderTitle,
	requestedEnrichment,
	toolCallingProblem,
} from "./contender-draft";
import { scopeFilterOf } from "./contender-scope";
import type {
	ContenderRequest,
	ExperimentDraft,
	ExperimentRequestRead,
} from "./experiment-types";

const catalogOf = (
	catalogs: readonly StrategyParameterCatalog[],
	contender: ContenderDraft,
) => catalogs.find((catalog) => catalog.strategy === contender.strategy);

function contenderOverrides(contender: ContenderDraft): ProviderSelections {
	const overrides: ProviderSelections = {};
	if (contender.languageModel) overrides.llm = contender.languageModel;
	if (contender.enrichmentModel)
		overrides.enrichment_llm = contender.enrichmentModel;
	if (contender.embeddingModel) overrides.embedding = contender.embeddingModel;
	if (contender.routingModel)
		overrides.routing_decision = contender.routingModel;
	if (contender.rerankDecisionModel)
		overrides.rerank_decision = contender.rerankDecisionModel;
	return chosenProviders(overrides);
}

const contenderRequest = (
	contender: ContenderDraft,
	catalog: StrategyParameterCatalog | undefined,
): ContenderRequest => ({
	contender_id: contender.contenderId,
	name: contenderTitle(contender, catalog),
	strategy: contender.strategy,
	index_id: contender.indexId,
	parameters: Object.keys(contender.parameters).length
		? { [contender.strategy]: contender.parameters }
		: {},
	query_enrichment: requestedEnrichment(contender),
	providers: contenderOverrides(contender),
	...(contender.vectorStore && {
		vector_store_connection_id: contender.vectorStore.connectionId,
	}),
	...(contender.answerApproach && {
		answer_approach: {
			source: contender.answerApproach.source,
			approach_id: contender.answerApproach.approachId,
		},
	}),
	...(scopeFilterOf(contender.scope) && {
		concept_filter: scopeFilterOf(contender.scope),
	}),
});

/** Why the index of a contender can not serve its architecture; a graph can go out of date while the form is open. */
type EntityGraphProblemOf = (contender: ContenderDraft) => string | null;
const noProblem: EntityGraphProblemOf = () => null;

/** The first problem of each contender, named by its row number. */
export function contenderProblems(
	draft: ExperimentDraft,
	catalogs: readonly StrategyParameterCatalog[],
	modelsWithoutTools: ReadonlySet<string> = new Set(),
	entityGraphProblemOf: EntityGraphProblemOf = noProblem,
): string[] {
	return draft.contenders.flatMap((contender, position) => {
		const row = `Contender ${position + 1}`;
		const unavailable = draft.unavailableStrategies.get(contender.strategy);
		if (unavailable)
			return [
				`${row}: ${catalogOf(catalogs, contender)?.label ?? contender.strategy} is unavailable. ${unavailable}`,
			];
		const graphProblem = entityGraphProblemOf(contender);
		if (graphProblem) return [`${row}: ${graphProblem}`];
		const missingModel = missingModelMessage(contenderOverrides(contender));
		if (missingModel) return [`${row}: ${missingModel}`];
		const toolProblem = toolCallingProblem(contender, modelsWithoutTools);
		if (toolProblem) return [`${row}: ${toolProblem}`];
		const firstError = Object.values(
			contenderParameterErrors(contender, catalogOf(catalogs, contender)),
		)[0];
		return firstError ? [`${row}: ${firstError}`] : [];
	});
}

export function readExperimentRequest(
	draft: ExperimentDraft,
	catalogs: readonly StrategyParameterCatalog[],
	modelsWithoutTools: ReadonlySet<string> = new Set(),
	entityGraphProblemOf: EntityGraphProblemOf = noProblem,
): ExperimentRequestRead {
	const name = draft.name.trim();
	if (!name) return { ok: false, message: "Name the experiment first." };
	if (!draft.knowledgeBaseId) {
		return { ok: false, message: "Pick a knowledge base." };
	}
	if (!draft.testsetId) {
		return {
			ok: false,
			message: "Pick a test set assigned to that knowledge base.",
		};
	}
	if (draft.contenders.length === 0) {
		return { ok: false, message: "Add at least one contender." };
	}
	const missingModel = missingModelMessage(draft.providers);
	if (missingModel) return { ok: false, message: missingModel };
	const [firstProblem] = contenderProblems(
		draft,
		catalogs,
		modelsWithoutTools,
		entityGraphProblemOf,
	);
	if (firstProblem) return { ok: false, message: firstProblem };
	return {
		ok: true,
		request: {
			name,
			testset_id: draft.testsetId,
			knowledge_base_id: draft.knowledgeBaseId,
			contenders: draft.contenders.map((contender) =>
				contenderRequest(contender, catalogOf(catalogs, contender)),
			),
			providers: chosenProviders(draft.providers),
			baseline_contender_id: draft.contenders[0].contenderId,
			...(draft.maxConcurrentRuns !== null && {
				max_concurrent_runs: draft.maxConcurrentRuns,
			}),
			...(draft.providerMaxAttempts !== null && {
				provider_max_attempts: draft.providerMaxAttempts,
			}),
			...(draft.evaluators.length > 0 && { evaluators: draft.evaluators }),
			scoring: draft.scoring,
		},
	};
}
