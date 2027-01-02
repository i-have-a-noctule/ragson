import type {
	ParameterSpec,
	StrategyParameterCatalog,
} from "@/features/strategies";
import {
	CONTEXT_DELIVERY,
	type ContenderDraft,
	type ContenderSetting,
	MAX_SEARCHES,
} from "./contender-draft";
import {
	type ContenderStageColumn,
	contenderColumns,
	QUERY_STAGE,
} from "./contender-pipeline";
import { RERANK_STAGE_ID } from "./contender-setup";
import { FACT_FILTER_PARAMETER } from "./entity-graph-choice";
import { RESCORE_PARAMETER } from "./rescore-setting";

// Every other parameter is advanced, so a new server parameter never makes the pipeline taller.
const KEY_PARAMETERS: ReadonlySet<string> = new Set([
	"top_k",
	MAX_SEARCHES,
	RESCORE_PARAMETER,
	FACT_FILTER_PARAMETER,
]);

/** A model of one pipeline stage that a contender may pick apart from the judge's. */
export type StageModel = "routingModel" | "rerankDecisionModel";

const RERANKER_PARAMETER = "reranker";
const DECISION_RERANKER = "decision";

export interface StageLayout {
	/** Joins the ids of the stages, so it names the column. */
	key: string;
	stages: ContenderStageColumn["stages"];
	settings: readonly ContenderSetting[];
	keyParameters: readonly ParameterSpec[];
	advancedParameters: readonly ParameterSpec[];
	/** Stage models fold with the advanced parameters, and show only while their stage runs. */
	advancedModels: readonly StageModel[];
	advancedTotal: number;
	changedAdvancedCount: number;
}

export interface ContenderLayout {
	stages: readonly StageLayout[];
	advancedCount: number;
}

/**
 * The pipeline of an open contender, always shown: each stage holds the settings most comparisons
 * change and folds its other parameters into its own advanced list. Each control has one place.
 * The rescore shows only for a contender that searches a quantized index. Who searches is not here,
 * because the contender shows it beside its architecture.
 */
export function contenderLayout(
	contender: Pick<ContenderDraft, "parameters"> &
		Partial<
			Pick<
				ContenderDraft,
				"enrichment" | "routingModel" | "rerankDecisionModel"
			>
		>,
	catalog: StrategyParameterCatalog,
	{ showsRescore = true }: { showsRescore?: boolean } = {},
): ContenderLayout {
	const stages = contenderColumns(catalog, contender.parameters).map(
		(column): StageLayout => {
			const parameters = column.parameters.filter(
				(spec) =>
					spec.name !== CONTEXT_DELIVERY &&
					(showsRescore || spec.name !== RESCORE_PARAMETER),
			);
			const advancedParameters = parameters.filter(
				(spec) => !KEY_PARAMETERS.has(spec.name),
			);
			const advancedModels = stageModelsOf(column, contender, catalog);
			const changedModelCount = advancedModels.filter(
				(model) => (contender[model] ?? null) !== null,
			).length;
			return {
				key: column.stages.map((stage) => stage.id).join("+"),
				stages: column.stages,
				settings: column.settings,
				keyParameters: parameters.filter((spec) =>
					KEY_PARAMETERS.has(spec.name),
				),
				advancedParameters,
				advancedModels,
				advancedTotal: advancedParameters.length + advancedModels.length,
				changedAdvancedCount:
					advancedParameters.filter((spec) => spec.name in contender.parameters)
						.length + changedModelCount,
			};
		},
	);
	return {
		stages,
		advancedCount: stages.reduce(
			(count, stage) => count + stage.advancedTotal,
			0,
		),
	};
}

/** The label of the fold of one stage: its advanced settings and how many of them changed. */
export function describeStageAdvanced({
	advancedTotal,
	changedAdvancedCount,
}: Pick<StageLayout, "advancedTotal" | "changedAdvancedCount">): string {
	const total = `${advancedTotal} advanced`;
	return changedAdvancedCount === 0
		? total
		: `${total}, ${changedAdvancedCount} changed`;
}

/** Routing runs while the technique is on; a decision rerank while the reranker is the decision model. */
function stageModelsOf(
	column: ContenderStageColumn,
	contender: Partial<Pick<ContenderDraft, "enrichment" | "parameters">>,
	catalog: StrategyParameterCatalog,
): StageModel[] {
	const stageIds = new Set(column.stages.map((stage) => stage.id));
	const models: StageModel[] = [];
	if (
		stageIds.has(QUERY_STAGE.id) &&
		contender.enrichment?.routing !== undefined
	)
		models.push("routingModel");
	const rerankerSpec = catalog.parameters.find(
		(spec) => spec.name === RERANKER_PARAMETER,
	);
	const reranker =
		contender.parameters?.[RERANKER_PARAMETER] ?? rerankerSpec?.default;
	if (stageIds.has(RERANK_STAGE_ID) && reranker === DECISION_RERANKER)
		models.push("rerankDecisionModel");
	return models;
}
