import {
	ENRICHMENT_ORDER,
	type EnrichmentTechnique,
	type ParameterSpec,
	type ParameterValue,
} from "@/features/strategies";

/**
 * A technique is on when it has an entry; the entry holds only its changed settings. A request
 * sends it as it is, and the backend fills in the settings left out.
 */
export type EnrichmentDraft = Readonly<
	Partial<Record<EnrichmentTechnique, Readonly<Record<string, ParameterValue>>>>
>;

export const NO_ENRICHMENT: EnrichmentDraft = {};

const NO_CHANGED_SETTINGS: Readonly<Record<string, ParameterValue>> = {};

/** The techniques run by a language model; routing runs on the shared decision model. */
const ENRICHMENT_MODEL_TECHNIQUES: ReadonlySet<EnrichmentTechnique> = new Set(
	ENRICHMENT_ORDER.filter((technique) => technique !== "routing"),
);

export const enabledTechniques = (
	enrichment: EnrichmentDraft,
): EnrichmentTechnique[] =>
	ENRICHMENT_ORDER.filter((technique) => enrichment[technique] !== undefined);

export const usesEnrichmentModel = (enrichment: EnrichmentDraft): boolean =>
	enabledTechniques(enrichment).some((technique) =>
		ENRICHMENT_MODEL_TECHNIQUES.has(technique),
	);

export function withTechnique(
	enrichment: EnrichmentDraft,
	technique: EnrichmentTechnique,
	isOn: boolean,
): EnrichmentDraft {
	const { [technique]: _previous, ...others } = enrichment;
	return isOn ? { ...others, [technique]: NO_CHANGED_SETTINGS } : others;
}

export function withEnrichmentSetting(
	enrichment: EnrichmentDraft,
	technique: EnrichmentTechnique,
	spec: ParameterSpec,
	value: ParameterValue,
): EnrichmentDraft {
	const { [spec.name]: _previous, ...otherSettings } =
		enrichment[technique] ?? NO_CHANGED_SETTINGS;
	return {
		...enrichment,
		[technique]:
			value === spec.default
				? otherSettings
				: { ...otherSettings, [spec.name]: value },
	};
}

export const enrichmentSettingOf = (
	enrichment: EnrichmentDraft,
	technique: EnrichmentTechnique,
	spec: ParameterSpec,
): ParameterValue => enrichment[technique]?.[spec.name] ?? spec.default;

export const changedEnrichmentSettingCount = (
	enrichment: EnrichmentDraft,
): number =>
	enabledTechniques(enrichment).reduce(
		(count, technique) =>
			count +
			1 +
			Object.keys(enrichment[technique] ?? NO_CHANGED_SETTINGS).length,
		0,
	);

type EnrichmentCatalog = readonly {
	technique: EnrichmentTechnique;
	parameters: readonly ParameterSpec[];
}[];

/** The value of a setting; undefined while its technique is off or the catalog does not list it. */
function activeSettingOf(
	enrichment: EnrichmentDraft,
	catalog: EnrichmentCatalog,
	technique: EnrichmentTechnique,
	name: string,
): ParameterValue | undefined {
	if (enrichment[technique] === undefined) return undefined;
	const spec = catalog
		.find((entry) => entry.technique === technique)
		?.parameters.find((parameter) => parameter.name === name);
	return spec && enrichmentSettingOf(enrichment, technique, spec);
}

/** The most search queries of one question. Mirrors the enrichers of ragson_sdk.query_enrichment. */
export function searchQueryLimit(
	enrichment: EnrichmentDraft,
	catalog: EnrichmentCatalog,
): number {
	const keepsOriginal = activeSettingOf(
		enrichment,
		catalog,
		"rewriting",
		"keep_original_query",
	);
	const subQuestions = activeSettingOf(
		enrichment,
		catalog,
		"decomposition",
		"maximum_sub_questions",
	);
	const addsHypotheticalAnswers = activeSettingOf(
		enrichment,
		catalog,
		"hypothetical_answer",
		"keep_original_query",
	);
	const queryCount = (keepsOriginal ? 1 : 0) + Number(subQuestions ?? 1);
	return addsHypotheticalAnswers ? queryCount * 2 : queryCount;
}

/** Whether the explainer may turn a technique on: supported, available and not on yet. */
export const canTurnOnTechnique = (
	enrichment: EnrichmentDraft,
	technique: EnrichmentTechnique,
	supportedTechniques: readonly EnrichmentTechnique[],
	isAvailable: boolean,
): boolean =>
	isAvailable &&
	supportedTechniques.includes(technique) &&
	enrichment[technique] === undefined;

/** Drops the techniques an architecture does not support, for example all but rewriting on Just grep. */
export function supportedEnrichment(
	enrichment: EnrichmentDraft,
	supportedTechniques: readonly EnrichmentTechnique[],
): EnrichmentDraft {
	return Object.fromEntries(
		enabledTechniques(enrichment)
			.filter((technique) => supportedTechniques.includes(technique))
			.map((technique) => [technique, enrichment[technique]]),
	);
}
