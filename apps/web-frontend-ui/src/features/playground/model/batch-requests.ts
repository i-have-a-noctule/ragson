import { chosenProviders, missingModelMessage } from "@/features/providers";
import { comparedStrategies, strategyInfo } from "@/features/strategies";
import type {
	BatchJobSnapshot,
	BatchRequest,
	BatchRequestDraft,
	ExecutionRecord,
	PlaygroundSelection,
	StrategyName,
	StrategyParameterOverrides,
} from "./playground-types";

const countNoun = (count: number, singular: string, plural: string) =>
	`${count} ${count === 1 ? singular : plural}`;

export function readBatchRequest(
	selection: PlaygroundSelection,
	parameterOverridesFor: (
		strategies: StrategyName[],
	) => StrategyParameterOverrides,
): BatchRequestDraft {
	const query = selection.query.trim();
	if (!query) return { ok: false, message: "Write a question first." };
	const strategies = comparedStrategies(
		selection.strategies,
		selection.unavailableStrategies,
	);
	if (strategies.length === 0) {
		return { ok: false, message: "Pick at least one architecture to compare." };
	}
	if (selection.knowledgeBaseIds.length === 0) {
		return { ok: false, message: "Pick at least one ingested knowledge base." };
	}
	if (selection.indexIds.length === 0) {
		return { ok: false, message: "Pick at least one index to run against." };
	}
	const missingModel = missingModelMessage(selection.providers);
	if (missingModel) return { ok: false, message: missingModel };
	return {
		ok: true,
		batch: {
			query,
			strategies,
			knowledge_base_ids: selection.knowledgeBaseIds,
			index_ids: selection.indexIds,
			providers: chosenProviders(selection.providers),
			parameters: parameterOverridesFor(strategies),
		},
	};
}

function describeParameters(batch: BatchRequest): string {
	const customizedLabels = batch.strategies
		.filter((strategy) => batch.parameters[strategy])
		.map((strategy) => strategyInfo(strategy).label);
	return customizedLabels.length
		? `custom parameters for ${customizedLabels.join(", ")}`
		: "research default parameters";
}

export function describeRunSettings(batch: BatchRequest): string {
	const runCount = batch.strategies.length * batch.index_ids.length;
	return [
		batch.knowledge_base_ids.join(", "),
		countNoun(batch.index_ids.length, "index", "indexes"),
		`${runCount} runs`,
		describeParameters(batch),
	].join(" · ");
}

export function storedSnapshot(
	record: ExecutionRecord,
): BatchJobSnapshot | null {
	if (record.batch) return record.batch;
	if (!record.single) return null;
	const { result, evaluation } = record.single;
	return {
		job_id: record.summary.execution_id,
		status: "completed",
		strategies: [result.strategy],
		index_ids: [result.index_id],
		runs: [
			{
				strategy: result.strategy,
				index_id: result.index_id,
				status: "done",
				result,
				error: null,
				evaluation,
				evaluation_error: null,
			},
		],
		embedding_warm_up_ms: null,
		created_at: record.summary.created_at,
		started_at: null,
		finished_at: record.summary.finished_at,
	};
}

export function describeStoredRun(
	record: ExecutionRecord,
	snapshot: BatchJobSnapshot,
): string {
	return [
		record.summary.knowledge_base_ids.join(", "),
		countNoun(snapshot.index_ids.length, "index", "indexes"),
		`${snapshot.runs.length} runs`,
		"saved run",
	].join(" · ");
}
