import type {
	ParameterValue,
	PipelineStage,
	StrategyParameterCatalog,
} from "@/features/strategies";
import type { ContenderSetting } from "./contender-draft";
import { contenderLayout, type StageLayout } from "./contender-layout";
import { QUERY_STAGE } from "./contender-pipeline";
import {
	EVIDENCE_JUDGE_STAGE_ID,
	RERANK_STAGE_ID,
	type SetupCell,
	type SetupGroup,
} from "./contender-setup";
import type { Contender } from "./experiment-types";

const QUERY_ENRICHMENT_GROUP = "query-enrichment";
const INDEX_GROUP = "index";
const PARAMETERS_GROUP = "parameters";
const MODELS_GROUP = "models";
const PROMPTS_GROUP = "prompts";

export interface ReadoutSetting {
	key: string;
	label: string;
	text: string;
	isChanged: boolean;
}

export interface ReadoutColumn {
	key: string;
	stages: readonly PipelineStage[];
	settings: readonly ReadoutSetting[];
}

interface ReadoutRow {
	label: string;
	cell: SetupCell;
}

const rowKey = (groupId: string, rowId: string) => `${groupId}/${rowId}`;

function rowsAt(
	groups: readonly SetupGroup[],
	position: number,
): Map<string, ReadoutRow> {
	return new Map(
		groups.flatMap((group) =>
			group.rows.flatMap((row) => {
				const cell = row.cells[position];
				return cell
					? [[rowKey(group.id, row.id), { label: row.label, cell }] as const]
					: [];
			}),
		),
	);
}

const rowKeysOfGroup = (groups: readonly SetupGroup[], groupId: string) =>
	groups
		.find((group) => group.id === groupId)
		?.rows.map((row) => rowKey(groupId, row.id)) ?? [];

function settingRowKeys(
	setting: ContenderSetting,
	groups: readonly SetupGroup[],
): string[] {
	switch (setting) {
		case "queryEnrichment":
			return [
				...rowKeysOfGroup(groups, QUERY_ENRICHMENT_GROUP),
				rowKey(MODELS_GROUP, "enrichment_llm"),
			];
		case "index":
			return rowKeysOfGroup(groups, INDEX_GROUP);
		case "languageModel":
			return [rowKey(MODELS_GROUP, "llm")];
		case "answerApproach":
			return [rowKey(PROMPTS_GROUP, "answer_approach")];
	}
}

function stageModelRowKeys(stage: StageLayout): string[] {
	const stageIds = new Set(
		stage.stages.map((pipelineStage) => pipelineStage.id),
	);
	return [
		...(stageIds.has(QUERY_STAGE.id)
			? [rowKey(MODELS_GROUP, "routing_decision")]
			: []),
		...(stageIds.has(RERANK_STAGE_ID)
			? [
					rowKey(MODELS_GROUP, "rerank"),
					rowKey(MODELS_GROUP, "rerank_decision"),
				]
			: []),
		...(stageIds.has(EVIDENCE_JUDGE_STAGE_ID)
			? [rowKey(MODELS_GROUP, "judge_llm")]
			: []),
	];
}

function stageRowKeys(
	stage: StageLayout,
	groups: readonly SetupGroup[],
): string[] {
	return [
		...stage.settings.flatMap((setting) => settingRowKeys(setting, groups)),
		...[...stage.keyParameters, ...stage.advancedParameters].map((spec) =>
			rowKey(PARAMETERS_GROUP, spec.name),
		),
		...stageModelRowKeys(stage),
	];
}

/**
 * The pipeline of a saved contender as it ran, read-only: each setting under the stage it tunes,
 * advanced ones included, with the text and the changed mark of the setup table, so both agree.
 * A setting the contender does not use is left out.
 */
export function contenderReadout(
	contender: Contender,
	catalog: StrategyParameterCatalog,
	groups: readonly SetupGroup[],
	position: number,
): ReadoutColumn[] {
	const rows = rowsAt(groups, position);
	const parameters: Record<string, ParameterValue> =
		contender.parameters[contender.strategy];
	return contenderLayout({ parameters }, catalog).stages.map((stage) => ({
		key: stage.key,
		stages: stage.stages,
		settings: stageRowKeys(stage, groups).flatMap((key) => {
			const row = rows.get(key);
			if (!row || row.cell.tone === "absent") return [];
			return [
				{
					key,
					label: row.label,
					text: row.cell.text,
					isChanged: row.cell.tone === "changed",
				},
			];
		}),
	}));
}
