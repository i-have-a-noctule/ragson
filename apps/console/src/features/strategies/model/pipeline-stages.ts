import type {
	ParameterCondition,
	ParameterSpec,
	ParameterValue,
	PipelineStage,
	StrategyParameterCatalog,
} from "./strategy-types";

export type StageKind = PipelineStage["kind"];

export const ANSWER_STAGE_ID = "answer";

export const STAGE_KIND_LABELS: Record<StageKind, string> = {
	retrieval: "Retrieval",
	fusion: "Fusion",
	scoring: "Scoring",
	model: "Model call",
};

export const pipelineStagesOf = (catalog: StrategyParameterCatalog) =>
	catalog.pipeline.flat();

// Each column lists the settings of its stages once, in catalog order.
export function columnParameters(
	catalog: StrategyParameterCatalog,
): ParameterSpec[][] {
	return catalog.pipeline.map((column) => {
		const stageParameterNames = new Set(
			column.flatMap((stage) => stage.parameter_names),
		);
		return catalog.parameters.filter((spec) =>
			stageParameterNames.has(spec.name),
		);
	});
}

// A parameter no stage names still shows in its own group, so a new backend setting is never hidden.
export function unstagedParameters(
	catalog: StrategyParameterCatalog,
): ParameterSpec[] {
	const staged = new Set(
		pipelineStagesOf(catalog).flatMap((stage) => stage.parameter_names),
	);
	return catalog.parameters.filter((spec) => !staged.has(spec.name));
}

const columnLabelsOf = (catalog: StrategyParameterCatalog, joiner: string) =>
	catalog.pipeline.map((column) =>
		column.map((stage) => stage.label).join(joiner),
	);

export const pipelineSummaryOf = (catalog: StrategyParameterCatalog) =>
	columnLabelsOf(catalog, " and ").join(", then ");

export const pipelineFlowOf = (catalog: StrategyParameterCatalog) =>
	columnLabelsOf(catalog, " + ").join(" → ");

/**
 * The settings that apply with these values: a setting with a `shown_when` condition shows only
 * while the parameter it names (its value, else its default) equals the expected value.
 */
export function visibleParameters(
	specs: readonly ParameterSpec[],
	values: Readonly<Record<string, ParameterValue>>,
): ParameterSpec[] {
	return specs.filter((spec) => {
		const condition = spec.shown_when;
		return !condition || meetsCondition(condition, specs, values);
	});
}

/** Whether the parameter of the condition (its value, else its default) equals the expected value. */
export function meetsCondition(
	condition: ParameterCondition,
	specs: readonly ParameterSpec[],
	values: Readonly<Record<string, ParameterValue>>,
): boolean {
	const owner = specs.find(
		(candidate) => candidate.name === condition.parameter,
	);
	return (values[condition.parameter] ?? owner?.default) === condition.equals;
}
