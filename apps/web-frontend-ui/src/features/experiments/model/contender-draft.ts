import { DEFAULT_INDEX_ID } from "@/features/knowledge-bases";
import type { ProviderSelection } from "@/features/providers";
import {
	ENRICHMENT_COPY,
	formatParameterValue,
	type ParameterSpec,
	type ParameterValue,
	type StrategyName,
	type StrategyParameterCatalog,
} from "@/features/strategies";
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
	strategy: StrategyName;
	indexId: string;
	parameters: Readonly<Record<string, ParameterValue>>;
	enrichment: EnrichmentDraft;
	languageModel: ProviderSelection | null;
	enrichmentModel: ProviderSelection | null;
	embeddingModel: ProviderSelection | null;
}

/** The index setting also holds the embedding model, because an index is searched only with its own model. */
export type ContenderSetting = "queryEnrichment" | "index" | "languageModel";

const CONTENDER_ID_PREFIX = "contender-";

/** The next free id, so a duplicated or added row never collides with one already in the list. */
export function nextContenderId(contenders: readonly ContenderDraft[]): string {
	const used = new Set(contenders.map((contender) => contender.contenderId));
	let position = contenders.length + 1;
	while (used.has(`${CONTENDER_ID_PREFIX}${position}`)) position += 1;
	return `${CONTENDER_ID_PREFIX}${position}`;
}

const meaningfulParameters = (
	catalog: StrategyParameterCatalog | undefined,
	values: Readonly<Record<string, ParameterValue>>,
): Record<string, ParameterValue> =>
	Object.fromEntries(
		(catalog?.parameters ?? [])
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
		strategy,
		indexId: DEFAULT_INDEX_ID,
		parameters: meaningfulParameters(catalog, savedValues),
		enrichment: NO_ENRICHMENT,
		languageModel: null,
		enrichmentModel: null,
		embeddingModel: null,
	};
}

/** New query techniques; the enrichment model goes back to shared once no technique calls it. */
export const withEnrichment = (
	contender: ContenderDraft,
	enrichment: EnrichmentDraft,
): ContenderDraft => ({
	...contender,
	enrichment,
	enrichmentModel: usesEnrichmentModel(enrichment)
		? contender.enrichmentModel
		: null,
});

export const duplicatedContender = (
	contenders: readonly ContenderDraft[],
	source: ContenderDraft,
): ContenderDraft => ({ ...source, contenderId: nextContenderId(contenders) });

/**
 * A new architecture keeps the index, the models and the query techniques it supports; its
 * parameters start again from the saved values.
 */
export const withStrategy = (
	contender: ContenderDraft,
	strategy: StrategyName,
	catalog: StrategyParameterCatalog | undefined,
	savedValues: Readonly<Record<string, ParameterValue>> = {},
): ContenderDraft =>
	contender.strategy === strategy
		? contender
		: {
				...withEnrichment(
					contender,
					supportedEnrichment(
						contender.enrichment,
						catalog?.enrichment_techniques ?? [],
					),
				),
				strategy,
				parameters: meaningfulParameters(catalog, savedValues),
			};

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

export const parameterValueOf = (
	contender: ContenderDraft,
	spec: ParameterSpec,
): ParameterValue => contender.parameters[spec.name] ?? spec.default;

export const withDefaults = (contender: ContenderDraft): ContenderDraft => ({
	...contender,
	indexId: DEFAULT_INDEX_ID,
	parameters: {},
	enrichment: NO_ENRICHMENT,
	languageModel: null,
	enrichmentModel: null,
	embeddingModel: null,
});

export function changedSettingCount(contender: ContenderDraft): number {
	const changedOthers = [
		contender.indexId !== DEFAULT_INDEX_ID || contender.embeddingModel !== null,
		contender.languageModel !== null,
		contender.enrichmentModel !== null,
	].filter(Boolean).length;
	return (
		Object.keys(contender.parameters).length +
		changedEnrichmentSettingCount(contender.enrichment) +
		changedOthers
	);
}

/**
 * A readable name: the architecture with its query techniques, then each changed value, for
 * example "Hybrid BM25 + Rewrite · Top k 8".
 */
export function contenderName(
	contender: ContenderDraft,
	catalog: StrategyParameterCatalog | undefined,
): string {
	const changes = (catalog?.parameters ?? [])
		.filter((spec) => spec.name in contender.parameters)
		.map(
			(spec) =>
				`${spec.title} ${formatParameterValue(spec, contender.parameters[spec.name])}`,
		);
	if (contender.indexId !== DEFAULT_INDEX_ID)
		changes.push(`index ${contender.indexId}`);
	for (const model of [
		contender.languageModel,
		contender.enrichmentModel,
		contender.embeddingModel,
	]) {
		const modelName = model?.model.trim();
		if (modelName) changes.push(modelName);
	}
	const architecture = [
		catalog?.label ?? contender.strategy,
		...enabledTechniques(contender.enrichment).map(
			(technique) => ENRICHMENT_COPY[technique].label,
		),
	].join(" + ");
	return [architecture, ...changes].join(" · ");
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
		if (Number(parameterValueOf(contender, spec)) < floor)
			errors[spec.name] =
				`Must be at least ${floorSpec.title.toLowerCase()} (${floor}).`;
	}
	return errors;
}

const STARTING_STRATEGIES: readonly StrategyName[] = [
	"simple",
	"hybrid_bm25",
	"hybrid_bm25_rerank",
];

/**
 * The rows a new experiment opens with: the architecture another screen asked for, else three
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
