import { DEFAULT_INDEX_ID, indexLabelOf } from "@/features/knowledge-bases";
import { DIRECT_APPROACH_ID, type PromptEntry } from "@/features/prompts";
import type { ProviderSelection } from "@/features/providers";
import {
	atLeastMessage,
	ENRICHMENT_COPY,
	formatParameterValue,
	isOffValue,
	type ParameterSpec,
	type ParameterValue,
	type StrategyName,
	type StrategyParameterCatalog,
	visibleParameters,
} from "@/features/strategies";
import { ENTITY_GRAPH_STRATEGY } from "./entity-graph-choice";
import {
	changedEnrichmentSettingCount,
	type EnrichmentDraft,
	enabledTechniques,
	NO_ENRICHMENT,
	supportedEnrichment,
	usesEnrichmentModel,
} from "./query-enrichment-draft";

/**
 * One contender of a new experiment: an architecture with its own index, parameters, query
 * enrichment and models. Parameters hold only the values that differ from the backend default; a
 * null model means the contender uses the shared model chosen for the whole experiment.
 */
export interface ContenderDraft {
	contenderId: string;
	/** The name the user typed; null shows the name made from what the contender changes. */
	name: string | null;
	strategy: StrategyName;
	indexId: string;
	parameters: Readonly<Record<string, ParameterValue>>;
	enrichment: EnrichmentDraft;
	languageModel: ProviderSelection | null;
	enrichmentModel: ProviderSelection | null;
	embeddingModel: ProviderSelection | null;
	/** The decision model that routes the question; null uses the shared one, the judge's by default. */
	routingModel: ProviderSelection | null;
	/** The decision model of a decision rerank; null uses the shared one, the judge's by default. */
	rerankDecisionModel: ProviderSelection | null;
	/** The store of the index; null searches the default vector store. */
	vectorStore: ContenderVectorStore | null;
	/** How the answer model works toward its answer; null runs Direct, the answer prompt as it was. */
	answerApproach: ContenderAnswerApproach | null;
}

export interface ContenderAnswerApproach {
	source: "built_in" | "saved";
	approachId: string;
	name: string;
}

export interface ContenderVectorStore {
	connectionId: string;
	name: string;
}

/** The index setting also holds the embedding model, because an index is searched only with its own model. */
export type ContenderSetting =
	"queryEnrichment" | "index" | "languageModel" | "answerApproach";

const CONTENDER_ID_PREFIX = "contender-";

const DEFAULT_INDEX_SETTING = {
	indexId: DEFAULT_INDEX_ID,
	embeddingModel: null,
	vectorStore: null,
} as const;

/** The next free id, so a duplicated or added row never collides with one already in the list. */
export function nextContenderId(contenders: readonly ContenderDraft[]): string {
	const used = new Set(contenders.map((contender) => contender.contenderId));
	let position = contenders.length + 1;
	while (used.has(`${CONTENDER_ID_PREFIX}${position}`)) position += 1;
	return `${CONTENDER_ID_PREFIX}${position}`;
}

/** The changed values that apply: a value of a setting its condition hides is never sent. */
const meaningfulParameters = (
	catalog: StrategyParameterCatalog | undefined,
	values: Readonly<Record<string, ParameterValue>>,
): Record<string, ParameterValue> =>
	Object.fromEntries(
		visibleParameters(catalog?.parameters ?? [], values)
			.filter(
				(spec) => spec.name in values && values[spec.name] !== spec.default,
			)
			.map((spec) => [spec.name, values[spec.name]]),
	);

/** A new contender starts from the values saved on the Architectures screen. */
export function newContender(
	contenders: readonly ContenderDraft[],
	strategy: StrategyName,
	catalog: StrategyParameterCatalog | undefined,
	savedValues: Readonly<Record<string, ParameterValue>> = {},
): ContenderDraft {
	return {
		contenderId: nextContenderId(contenders),
		name: null,
		strategy,
		indexId: DEFAULT_INDEX_ID,
		parameters: meaningfulParameters(catalog, savedValues),
		enrichment: NO_ENRICHMENT,
		languageModel: null,
		enrichmentModel: null,
		embeddingModel: null,
		routingModel: null,
		rerankDecisionModel: null,
		vectorStore: null,
		answerApproach: null,
	};
}

const RERANK_STRATEGY: StrategyName = "hybrid_bm25_rerank";
const RERANKER_PARAMETER = "reranker";
const DECISION_RERANKER = "decision";

export const reranksWithDecisionModel = (
	contender: Pick<ContenderDraft, "strategy" | "parameters">,
) =>
	contender.strategy === RERANK_STRATEGY &&
	contender.parameters[RERANKER_PARAMETER] === DECISION_RERANKER;

/** A stage model is dropped once its stage stops running, so it is never sent or counted unseen. */
export const withRunningStageModels = (
	contender: ContenderDraft,
): ContenderDraft => {
	const routes = contender.enrichment.routing !== undefined;
	return {
		...contender,
		routingModel: routes ? contender.routingModel : null,
		rerankDecisionModel: reranksWithDecisionModel(contender)
			? contender.rerankDecisionModel
			: null,
	};
};

/** New query techniques; the enrichment model goes back to shared once no technique calls it. */
export const withEnrichment = (
	contender: ContenderDraft,
	enrichment: EnrichmentDraft,
): ContenderDraft =>
	withRunningStageModels({
		...contender,
		enrichment,
		enrichmentModel: usesEnrichmentModel(enrichment)
			? contender.enrichmentModel
			: null,
	});

export const duplicatedContender = (
	contenders: readonly ContenderDraft[],
	source: ContenderDraft,
): ContenderDraft => ({
	...source,
	contenderId: nextContenderId(contenders),
	name: null,
});

/**
 * A new architecture keeps the index, the models and the query techniques it supports; its
 * parameters start again from the saved values. One that uses no index drops the index, because
 * its form has no field that shows or changes it.
 */
export const withStrategy = (
	contender: ContenderDraft,
	strategy: StrategyName,
	catalog: StrategyParameterCatalog | undefined,
	savedValues: Readonly<Record<string, ParameterValue>> = {},
): ContenderDraft =>
	contender.strategy === strategy
		? contender
		: withRunningStageModels({
				...withEnrichment(
					contender,
					supportedEnrichment(
						contender.enrichment,
						catalog?.enrichment_techniques ?? [],
					),
				),
				name: null,
				strategy,
				parameters: meaningfulParameters(catalog, savedValues),
				...(catalog?.uses_index === false && DEFAULT_INDEX_SETTING),
			});

export function withParameter(
	contender: ContenderDraft,
	spec: ParameterSpec,
	value: ParameterValue,
): ContenderDraft {
	const { [spec.name]: _previous, ...others } = contender.parameters;
	return {
		...contender,
		parameters:
			value === spec.default ? others : { ...others, [spec.name]: value },
	};
}

/** A changed value, without the values of the settings it hides, so they leave the count and the request. */
export const withShownParameter = (
	contender: ContenderDraft,
	spec: ParameterSpec,
	value: ParameterValue,
	catalog: StrategyParameterCatalog | undefined,
): ContenderDraft => {
	const changed = withParameter(contender, spec, value);
	return withRunningStageModels({
		...changed,
		parameters: meaningfulParameters(catalog, changed.parameters),
	});
};

export const CONTEXT_DELIVERY = "context_delivery";
export const MAX_SEARCHES = "max_searches";
const SEARCH_TOOL_DELIVERY = "search_tool";

export const answersWithSearchTool = (contender: ContenderDraft): boolean =>
	contender.parameters[CONTEXT_DELIVERY] === SEARCH_TOOL_DELIVERY;

/** A search tool contender searches the keywords of its answer model, so it runs no query enrichment. */
export const requestedEnrichment = (
	contender: ContenderDraft,
): EnrichmentDraft =>
	answersWithSearchTool(contender) ? NO_ENRICHMENT : contender.enrichment;

/** The key of one model of one connection. */
export const modelKeyOf = (selection: ProviderSelection): string =>
	`${selection.connection_id}/${selection.model}`;

const JUST_GREP_STRATEGY: StrategyName = "just_grep";

/** Just grep loops over tool calls, and a ranked architecture in tool mode searches through one. */
export const answersThroughTools = (contender: ContenderDraft): boolean =>
	contender.strategy === JUST_GREP_STRATEGY || answersWithSearchTool(contender);

/** Why the contender can not run: it answers through tools with a model that can not call tools. */
export function toolCallingProblem(
	contender: ContenderDraft,
	modelsWithoutTools: ReadonlySet<string>,
): string | null {
	const model = contender.languageModel;
	if (model === null || !answersThroughTools(contender)) return null;
	if (!modelsWithoutTools.has(modelKeyOf(model))) return null;
	return answersWithSearchTool(contender)
		? `${model.model} can not call tools. Pick another model, or use Classic RAG.`
		: `${model.model} can not call tools. Pick another model.`;
}

export const parameterValueOf = (
	contender: ContenderDraft,
	spec: ParameterSpec,
): ParameterValue => contender.parameters[spec.name] ?? spec.default;

/** The "Who searches" setting; undefined for an architecture without the choice, such as Just grep. */
export const searchModeSpecOf = (
	catalog: StrategyParameterCatalog | undefined,
): ParameterSpec | undefined =>
	catalog?.parameters.find(({ name }) => name === CONTEXT_DELIVERY);

/** "Classic RAG" or "RAG as a tool"; null for an architecture without the choice. */
export function searchModeLabelOf(
	contender: ContenderDraft,
	catalog: StrategyParameterCatalog | undefined,
): string | null {
	const spec = searchModeSpecOf(catalog);
	return spec
		? formatParameterValue(spec, parameterValueOf(contender, spec))
		: null;
}

/** The default index can have no entity graph, so a contender that needs one keeps its index. */
const needsItsOwnIndex = (contender: ContenderDraft) =>
	contender.strategy === ENTITY_GRAPH_STRATEGY;

const indexSettingOf = ({
	indexId,
	embeddingModel,
	vectorStore,
}: ContenderDraft) => ({ indexId, embeddingModel, vectorStore });

export const withDefaults = (contender: ContenderDraft): ContenderDraft => ({
	...contender,
	indexId: DEFAULT_INDEX_ID,
	parameters: {},
	enrichment: NO_ENRICHMENT,
	languageModel: null,
	enrichmentModel: null,
	embeddingModel: null,
	routingModel: null,
	rerankDecisionModel: null,
	vectorStore: null,
	answerApproach: null,
	...(needsItsOwnIndex(contender) && indexSettingOf(contender)),
});

/** One more contender of the last architecture, on its default settings. */
export const addedContender = (
	contenders: readonly ContenderDraft[],
	last: ContenderDraft,
	catalog: StrategyParameterCatalog | undefined,
	savedValues: Readonly<Record<string, ParameterValue>> = {},
): ContenderDraft => ({
	...newContender(contenders, last.strategy, catalog, savedValues),
	...(needsItsOwnIndex(last) && indexSettingOf(last)),
});

/** Null, or the Direct approach, runs the answer prompt as it was. */
export const withAnswerApproach = (
	contender: ContenderDraft,
	approach: PromptEntry | null,
): ContenderDraft => ({
	...contender,
	answerApproach:
		approach === null || approach.prompt_id === DIRECT_APPROACH_ID
			? null
			: {
					source: approach.source,
					approachId: approach.prompt_id,
					name: approach.name,
				},
});

/** The same contender with the saved text of its approach; one that uses another approach is unchanged. */
export const withSavedApproach = (
	contender: ContenderDraft,
	approach: PromptEntry,
): ContenderDraft =>
	contender.answerApproach?.approachId === approach.prompt_id
		? withAnswerApproach(contender, approach)
		: contender;

/** A contender that used a deleted approach goes back to Direct, because the server would refuse it. */
export const withoutApproach = (
	contender: ContenderDraft,
	promptId: string,
): ContenderDraft =>
	contender.answerApproach?.approachId === promptId
		? withAnswerApproach(contender, null)
		: contender;

/** The index setting is one choice of index, embedding model and vector store. */
export const changesIndex = (contender: ContenderDraft): boolean =>
	contender.indexId !== DEFAULT_INDEX_ID ||
	contender.embeddingModel !== null ||
	contender.vectorStore !== null;

export function changedSettingCount(contender: ContenderDraft): number {
	const changedOthers = [
		changesIndex(contender),
		contender.languageModel !== null,
		contender.enrichmentModel !== null,
		contender.routingModel !== null,
		contender.rerankDecisionModel !== null,
		contender.answerApproach !== null,
	].filter(Boolean).length;
	return (
		Object.keys(contender.parameters).length +
		changedEnrichmentSettingCount(contender.enrichment) +
		changedOthers
	);
}

/**
 * A short readable name: the architecture with its query techniques, then the first changed value
 * only, for example "Hybrid BM25 + Rewrite · Top k 8". The other changes show as the changed count
 * beside the name, so a long list of changes never makes a long name. An index reads by its label
 * ("Semantic p95"), never by its id.
 */
export function contenderName(
	contender: ContenderDraft,
	catalog: StrategyParameterCatalog | undefined,
): string {
	const changes = (catalog?.parameters ?? [])
		.filter((spec) => spec.name in contender.parameters)
		.map((spec) => {
			const value = formatParameterValue(spec, contender.parameters[spec.name]);
			return spec.name === CONTEXT_DELIVERY ? value : `${spec.title} ${value}`;
		});
	if (contender.indexId !== DEFAULT_INDEX_ID)
		changes.push(indexLabelOf(contender.indexId).text);
	for (const model of [
		contender.languageModel,
		contender.enrichmentModel,
		contender.embeddingModel,
		contender.routingModel,
		contender.rerankDecisionModel,
	]) {
		const modelName = model?.model.trim();
		if (modelName) changes.push(modelName);
	}
	if (contender.vectorStore) changes.push(contender.vectorStore.name);
	if (contender.answerApproach) changes.push(contender.answerApproach.name);
	const architecture = [
		catalog?.label ?? contender.strategy,
		...enabledTechniques(contender.enrichment).map(
			(technique) => ENRICHMENT_COPY[technique].label,
		),
	].join(" + ");
	return [architecture, ...changes.slice(0, 1)].join(" · ");
}

/** The name the contender shows everywhere: the one typed, else the one made from its changes. */
export const contenderTitle = (
	contender: ContenderDraft,
	catalog: StrategyParameterCatalog | undefined,
): string => contender.name?.trim() || contenderName(contender, catalog);

/** The baseline is the first contender, so making one the baseline moves it to the front. */
export const movedToFront = (
	contenders: readonly ContenderDraft[],
	position: number,
): ContenderDraft[] => {
	const moved = contenders[position];
	if (!moved || position === 0) return [...contenders];
	return [moved, ...contenders.filter((_, index) => index !== position)];
};

/** The numeric settings a sweep can vary, in catalog order; a setting its condition hides is left out. */
export const sweepableParameters = (
	catalog: StrategyParameterCatalog | undefined,
	values: Readonly<Record<string, ParameterValue>> = {},
): ParameterSpec[] =>
	visibleParameters(catalog?.parameters ?? [], values).filter(
		(spec) => spec.type === "integer" || spec.type === "number",
	);

export type SweepValuesRead =
	{ ok: true; values: number[] } | { ok: false; message: string };

/** Comma-separated values for one setting, each a number inside the setting bounds. */
export function readSweepValues(
	text: string,
	spec: ParameterSpec,
): SweepValuesRead {
	const parts = text
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);
	if (parts.length === 0)
		return { ok: false, message: "Type at least one value." };
	const values: number[] = [];
	for (const part of parts) {
		const value = Number(part);
		const isWhole = spec.type !== "integer" || Number.isInteger(value);
		const isAboveMinimum =
			(spec.minimum == null || value >= spec.minimum) &&
			(spec.exclusive_minimum == null || value > spec.exclusive_minimum);
		const isBelowMaximum = spec.maximum == null || value <= spec.maximum;
		if (
			!Number.isFinite(value) ||
			!isWhole ||
			!isAboveMinimum ||
			!isBelowMaximum
		)
			return {
				ok: false,
				message: `${part} is not a valid ${spec.title.toLowerCase()}.`,
			};
		if (!values.includes(value)) values.push(value);
	}
	return { ok: true, values };
}

/** One new contender per value: a copy of the base contender with only that setting changed. */
export function sweepContenders(
	contenders: readonly ContenderDraft[],
	base: ContenderDraft,
	spec: ParameterSpec,
	values: readonly number[],
): ContenderDraft[] {
	const added: ContenderDraft[] = [];
	for (const value of values) {
		const copy = duplicatedContender([...contenders, ...added], base);
		added.push(withParameter(copy, spec, value));
	}
	return added;
}

/** The values that break a cross-field rule, keyed by parameter name. */
export function contenderParameterErrors(
	contender: ContenderDraft,
	catalog: StrategyParameterCatalog | undefined,
): Record<string, string> {
	const errors: Record<string, string> = {};
	for (const spec of catalog?.parameters ?? []) {
		if (!spec.at_least_parameter) continue;
		const floorSpec = catalog?.parameters.find(
			(candidate) => candidate.name === spec.at_least_parameter,
		);
		if (!floorSpec) continue;
		const floor = Number(parameterValueOf(contender, floorSpec));
		const value = Number(parameterValueOf(contender, spec));
		if (value < floor && !isOffValue(spec, value))
			errors[spec.name] = atLeastMessage(spec, floorSpec.title, floor);
	}
	return errors;
}

/** Two contenders: the smallest comparison, and the one most people change from. */
const STARTING_STRATEGIES: readonly StrategyName[] = ["simple", "hybrid_bm25"];

/**
 * The rows a new experiment opens with: the architecture another screen asked for, else two
 * common ones that are available, else the first available one.
 */
export function startingContenders(
	requested: StrategyName | null,
	isAvailable: (strategy: StrategyName) => boolean,
	allStrategies: readonly StrategyName[],
	contenderFor: (
		contenders: readonly ContenderDraft[],
		strategy: StrategyName,
	) => ContenderDraft,
): ContenderDraft[] {
	const starting =
		requested && isAvailable(requested)
			? [requested]
			: STARTING_STRATEGIES.filter(isAvailable);
	const strategies = starting.length
		? starting
		: allStrategies.filter(isAvailable).slice(0, 1);
	const contenders: ContenderDraft[] = [];
	for (const strategy of strategies)
		contenders.push(contenderFor(contenders, strategy));
	return contenders;
}
