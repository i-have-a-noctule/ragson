import {
	describeIndex,
	type IndexInfo,
	indexLabelText,
} from "@/features/knowledge-bases";
import { ROLE_LABELS } from "@/features/providers";
import {
	ENRICHMENT_COPY,
	ENRICHMENT_ORDER,
	type EnrichmentTechnique,
	type EnrichmentTechniqueCatalog,
	formatParameterValue,
	type ParameterSpec,
	type ParameterValue,
	type StrategyDirectory,
	type StrategyParameterCatalog,
	strategyLabelOf,
} from "@/features/strategies";
import { formatInt } from "@/shared/lib/format";
import type { Contender } from "./experiment-types";

// Mirror the stage ids of ragson_sdk.strategies.rag_strategies: a contender uses the rerank and the
// evidence judge model only when its pipeline has that stage.
export const RERANK_STAGE_ID = "rerank";
export const EVIDENCE_JUDGE_STAGE_ID = "judge";

export const NOT_USED = "Not used";
const OFF = "Off";
const NO_TECHNIQUE = "None";
const INDEX_NOT_FOUND = "No longer in the knowledge base";
export const NOT_RECORDED = "Not recorded";
export const MODEL_DEFAULT = "Model default";
// Mirrors TEMPERATURE_PARAMETER_NAMES of ragson_sdk.strategies.schemas: the values a contender records
// as it ran them, because a model that refuses a temperature uses its own.
const TEMPERATURE_PARAMETERS: ReadonlySet<string> = new Set([
	"answer_temperature",
	"agent_turn_temperature",
	"enrichment_temperature",
	"judge_temperature",
]);
const SETTING_SEPARATOR = " · ";
// An experiment saved before approaches ran the answer prompt as it was: Direct.
const DIRECT_APPROACH_NAME = "Direct";

export type SetupCellTone = "same" | "changed" | "absent";

export interface SetupCell {
	text: string;
	/** Changed: differs from the baseline. Absent: the contender has no such setting. */
	tone: SetupCellTone;
}

export interface SetupRow {
	id: string;
	label: string;
	cells: SetupCell[];
}

export interface SetupGroup {
	id: string;
	label: string;
	rows: SetupRow[];
}

export interface ContenderSetupInput {
	contenders: readonly Contender[];
	baselineContenderId: string;
	enrichmentCatalog: readonly EnrichmentTechniqueCatalog[];
	/** Every index of the knowledge base, over every embedding model. */
	indexes: readonly IndexInfo[];
	directory: StrategyDirectory;
}

type CellText = string | null;
type ContenderRole = keyof Contender["provider_selections"];

const usedModelOf = (
	contender: Contender,
	role: ContenderRole,
): string | null =>
	contender.providers_used?.find((provenance) => provenance.role === role)
		?.model ??
	contender.provider_selections[role]?.model ??
	null;

const hasStage = (
	catalog: StrategyParameterCatalog | undefined,
	stageId: string,
) =>
	catalog?.pipeline.some((column) =>
		column.some((stage) => stage.id === stageId),
	) ?? false;

/** The store an index was searched in; an experiment saved before stores per index has none, so it reads the default store. */
const vectorStoreIdOf = (contender: Contender): string | null =>
	contender.vector_store?.connection_id ??
	contender.vector_store_connection_id ??
	null;

/** The index a contender searched, as the knowledge base holds it now. */
export function contenderIndexOf(
	indexes: readonly IndexInfo[],
	contender: Contender,
): IndexInfo | undefined {
	const embeddingModel = usedModelOf(contender, "embedding");
	const vectorStoreId = vectorStoreIdOf(contender);
	return indexes.find(
		(index) =>
			index.index_id === contender.index_id &&
			index.embedding_model === embeddingModel &&
			(vectorStoreId === null
				? index.in_default_vector_store
				: index.vector_store_connection_id === vectorStoreId),
	);
}

function parameterValueOf(
	contender: Contender,
	name: string,
): ParameterValue | undefined {
	const parameters: Record<string, ParameterValue> =
		contender.parameters[contender.strategy];
	return parameters[name];
}

const enabledTechniquesOf = (contender: Contender) =>
	ENRICHMENT_ORDER.filter((technique) =>
		Boolean(contender.query_enrichment[technique]),
	);

function techniqueText(
	contender: Contender,
	technique: EnrichmentTechnique,
	specs: readonly ParameterSpec[],
): string {
	const settings: Record<string, ParameterValue> | null | undefined =
		contender.query_enrichment[technique];
	if (!settings) return OFF;
	const settingTexts = specs.flatMap((spec) => {
		const settingValue = settings[spec.name];
		return settingValue === undefined
			? []
			: [`${spec.title} ${formatParameterValue(spec, settingValue)}`];
	});
	return ["On", ...settingTexts].join(SETTING_SEPARATOR);
}

function rowOf(
	id: string,
	label: string,
	texts: readonly CellText[],
	baselinePosition: number,
): SetupRow {
	const baselineText = texts[baselinePosition] ?? null;
	return {
		id,
		label,
		cells: texts.map((text) => {
			if (text === null) return { text: NOT_USED, tone: "absent" };
			return { text, tone: text === baselineText ? "same" : "changed" };
		}),
	};
}

function indexGroup(
	input: ContenderSetupInput,
	baselinePosition: number,
): SetupGroup {
	const { contenders, indexes } = input;
	const contenderIndexes = contenders.map((contender) =>
		contenderIndexOf(indexes, contender),
	);
	return {
		id: "index",
		label: "Index",
		rows: [
			rowOf(
				"index-id",
				"Index",
				contenders.map((contender, position) =>
					indexLabelText(
						contender.index_id,
						contenderIndexes[position]?.chunking,
					),
				),
				baselinePosition,
			),
			rowOf(
				"embedding-model",
				"Embedding model",
				contenders.map((contender) => usedModelOf(contender, "embedding")),
				baselinePosition,
			),
			rowOf(
				"vector-store",
				"Vector store",
				contenders.map(
					(contender) => contender.vector_store?.display_name ?? NOT_RECORDED,
				),
				baselinePosition,
			),
			rowOf(
				"chunking",
				"Chunking",
				contenderIndexes.map((index) =>
					index ? describeIndex(index) : INDEX_NOT_FOUND,
				),
				baselinePosition,
			),
			rowOf(
				"chunks",
				"Chunks",
				contenderIndexes.map((index) =>
					index ? formatInt(index.chunks) : INDEX_NOT_FOUND,
				),
				baselinePosition,
			),
		],
	};
}

function enrichmentGroup(
	input: ContenderSetupInput,
	baselinePosition: number,
): SetupGroup {
	const { contenders, enrichmentCatalog } = input;
	const usedTechniques = ENRICHMENT_ORDER.filter((technique) =>
		contenders.some((contender) => contender.query_enrichment[technique]),
	);
	const rows =
		usedTechniques.length === 0
			? [
					rowOf(
						"techniques",
						"Techniques",
						contenders.map(() => NO_TECHNIQUE),
						baselinePosition,
					),
				]
			: usedTechniques.map((technique) => {
					const specs =
						enrichmentCatalog.find((entry) => entry.technique === technique)
							?.parameters ?? [];
					return rowOf(
						technique,
						ENRICHMENT_COPY[technique].label,
						contenders.map((contender) =>
							techniqueText(contender, technique, specs),
						),
						baselinePosition,
					);
				});
	return { id: "query-enrichment", label: "Query enrichment", rows };
}

function parameterText(contender: Contender, spec: ParameterSpec): CellText {
	const parameterValue = parameterValueOf(contender, spec.name);
	const condition = spec.shown_when;
	const isHiddenByCondition =
		condition !== null &&
		condition !== undefined &&
		parameterValueOf(contender, condition.parameter) !== condition.equals;
	if (parameterValue === undefined || isHiddenByCondition) return null;
	if (!TEMPERATURE_PARAMETERS.has(spec.name))
		return formatParameterValue(spec, parameterValue);
	if (!contender.temperatures) return NOT_RECORDED;
	const appliedTemperature = contender.temperatures[spec.name];
	return appliedTemperature === null || appliedTemperature === undefined
		? MODEL_DEFAULT
		: formatParameterValue(spec, appliedTemperature);
}

function parameterGroup(
	input: ContenderSetupInput,
	baselinePosition: number,
): SetupGroup {
	const { contenders } = input;
	const specsByName = new Map<string, ParameterSpec>();
	for (const contender of contenders) {
		for (const spec of input.directory.get(contender.strategy)?.parameters ??
			[]) {
			if (!specsByName.has(spec.name)) specsByName.set(spec.name, spec);
		}
	}
	return {
		id: "parameters",
		label: "Parameters",
		rows: [...specsByName.values()].map((spec) =>
			rowOf(
				spec.name,
				spec.title,
				contenders.map((contender) => parameterText(contender, spec)),
				baselinePosition,
			),
		),
	};
}

function modelGroup(
	input: ContenderSetupInput,
	baselinePosition: number,
): SetupGroup {
	const { contenders, enrichmentCatalog } = input;
	const enrichmentModelTechniques = new Set(
		enrichmentCatalog
			.filter((entry) => entry.model_role === "enrichment_llm")
			.map((entry) => entry.technique),
	);
	const usesEnrichmentModel = (contender: Contender) =>
		enabledTechniquesOf(contender).some((technique) =>
			enrichmentModelTechniques.has(technique),
		);
	const modelWhen = (
		role: ContenderRole,
		isUsed: (contender: Contender) => boolean,
	): CellText[] =>
		contenders.map((contender) =>
			isUsed(contender) ? usedModelOf(contender, role) : null,
		);
	const rows = [
		rowOf(
			"llm",
			"Language model",
			modelWhen("llm", () => true),
			baselinePosition,
		),
		rowOf(
			"enrichment_llm",
			ROLE_LABELS.enrichment_llm,
			modelWhen("enrichment_llm", usesEnrichmentModel),
			baselinePosition,
		),
		rowOf(
			"rerank",
			ROLE_LABELS.rerank,
			modelWhen("rerank", (contender) =>
				hasStage(input.directory.get(contender.strategy), RERANK_STAGE_ID),
			),
			baselinePosition,
		),
		rowOf(
			"judge_llm",
			ROLE_LABELS.judge_llm,
			modelWhen("judge_llm", (contender) =>
				hasStage(
					input.directory.get(contender.strategy),
					EVIDENCE_JUDGE_STAGE_ID,
				),
			),
			baselinePosition,
		),
	];
	return {
		id: "models",
		label: "Models",
		rows: rows.filter((row) =>
			row.cells.some((cell) => cell.tone !== "absent"),
		),
	};
}

function promptGroup(
	input: ContenderSetupInput,
	baselinePosition: number,
): SetupGroup {
	const { contenders } = input;
	const promptNames = [
		...new Set(
			contenders.flatMap((contender) =>
				Object.keys(contender.prompt_versions ?? {}),
			),
		),
	].sort();
	const approachRow = rowOf(
		"answer_approach",
		"Answer approach",
		contenders.map(
			(contender) => contender.answer_approach?.name ?? DIRECT_APPROACH_NAME,
		),
		baselinePosition,
	);
	return {
		id: "prompts",
		label: "Prompts",
		rows: [
			approachRow,
			...promptNames.map((promptName) =>
				rowOf(
					promptName,
					promptName,
					contenders.map(
						(contender) => contender.prompt_versions?.[promptName] ?? null,
					),
					baselinePosition,
				),
			),
		],
	};
}

/**
 * The setup of every contender side by side, group by group: each cell says whether it differs
 * from the baseline, so the settings that make the comparison stand out from the ones that do not.
 */
export function contenderSetupGroups(input: ContenderSetupInput): SetupGroup[] {
	const baselinePosition = Math.max(
		0,
		input.contenders.findIndex(
			(contender) => contender.contender_id === input.baselineContenderId,
		),
	);
	const architectureGroup: SetupGroup = {
		id: "architecture",
		label: "Architecture",
		rows: [
			rowOf(
				"strategy",
				"Architecture",
				input.contenders.map((contender) =>
					strategyLabelOf(input.directory, contender.strategy),
				),
				baselinePosition,
			),
		],
	};
	return [
		architectureGroup,
		indexGroup(input, baselinePosition),
		enrichmentGroup(input, baselinePosition),
		parameterGroup(input, baselinePosition),
		modelGroup(input, baselinePosition),
		promptGroup(input, baselinePosition),
	].filter((group) => group.rows.length > 0);
}

/** How many settings of a contender differ from the baseline, the baseline itself included as 0. */
export const changedCountsOf = (groups: readonly SetupGroup[]): number[] =>
	groups
		.flatMap((group) => group.rows)
		.reduce<number[]>(
			(counts, row) =>
				row.cells.map(
					(cell, position) =>
						(counts[position] ?? 0) + (cell.tone === "changed" ? 1 : 0),
				),
			[],
		);
