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

/** The most search queries of one question. Mirrors the enrichers of ragson_sdk.query_enrichment. */
export function searchQueryLimit(
	enrichment: EnrichmentDraft,
	catalog: readonly {
		technique: EnrichmentTechnique;
		parameters: readonly ParameterSpec[];
	}[],
): number {
	const settingOf = (technique: EnrichmentTechnique, name: string) => {
		const spec = catalog
			.find((entry) => entry.technique === technique)
			?.parameters.find((parameter) => parameter.name === name);
		return spec && enrichment[technique] !== undefined
			? enrichmentSettingOf(enrichment, technique, spec)
			: undefined;
	};
	const rewritten = settingOf("rewriting", "keep_original_query") ? 2 : 1;
	const subQuestions = settingOf("decomposition", "maximum_sub_questions");
	const split =
		subQuestions === undefined
			? rewritten
			: rewritten - 1 + Number(subQuestions);
	return settingOf("hypothetical_answer", "keep_original_query")
		? split * 2
		: split;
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

/** Drops the techniques an architecture does not support, for example all but rewriting on agentic. */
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
