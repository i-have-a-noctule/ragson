import { formatPercent } from "@/shared/lib/format";
import { evaluatorSummaryOf, isSavedEvaluator } from "./evaluator-form";
import { placeholdersOf } from "./evaluator-placeholders";
import type { EvaluatorEntry } from "./evaluator-types";
import {
	type MetricInputText,
	type SampleAnswerId,
	sampleInputs,
} from "./sample-answers";

/** Who gives the score. */
export type MetricScorer =
	"judge" | "written_by_you" | "ready_made" | "formula" | "small_model";

export interface MetricScore {
	value: number;
	/** Why this sample answer gets this value. */
	reason: string;
}

export interface MetricExample {
	inputs: readonly MetricInputText[];
	/** None for an evaluator: only a paid trial gives its score. */
	score: MetricScore | null;
}

/** Everything that scores an answer is one metric, whoever gives the score. */
export interface Metric {
	id: string;
	label: string;
	/** What the metric tells about an answer, as one short question. */
	question: string;
	scorer: MetricScorer;
	cost: string;
	better: "higher" | "lower";
	badMeaning: string;
	goodMeaning: string;
	examples: Record<SampleAnswerId, MetricExample>;
	formatValue: (value: number) => string;
}

export interface MetricGroup {
	scorer: MetricScorer;
	label: string;
	costNote: string;
	metrics: readonly Metric[];
}

const GROUPS: readonly Omit<MetricGroup, "metrics">[] = [
	{ scorer: "judge", label: "AI judge", costNote: "1 call for all 4" },
	{
		scorer: "written_by_you",
		label: "Your own words",
		costNote: "1 call each",
	},
	{ scorer: "ready_made", label: "Ready-made", costNote: "1 call each" },
	{ scorer: "formula", label: "Formula", costNote: "Free" },
	{ scorer: "small_model", label: "Small AI model", costNote: "Low cost" },
];

export const SCORER_NAMES: Record<MetricScorer, string> = {
	judge: "AI judge",
	written_by_you: "AI, with your words",
	ready_made: "AI, with ready-made words",
	formula: "Formula",
	small_model: "Small AI model",
};

const EVALUATOR_COST = "1 decision call per answer";

export function metricOfEvaluator(evaluator: EvaluatorEntry): Metric {
	const reads = placeholdersOf(evaluator.instruction);
	const exampleOf = (sampleId: SampleAnswerId): MetricExample => ({
		inputs: sampleInputs(reads, sampleId),
		score: null,
	});
	return {
		id: evaluator.evaluator_id,
		label: evaluator.name,
		question: evaluatorSummaryOf(evaluator),
		scorer: isSavedEvaluator(evaluator) ? "written_by_you" : "ready_made",
		cost: EVALUATOR_COST,
		better: "higher",
		badMeaning: evaluator.fail_criterion,
		goodMeaning: evaluator.pass_criterion,
		examples: { good: exampleOf("good"), weak: exampleOf("weak") },
		formatValue: formatPercent,
	};
}

/** Every group in order; "Your own words" stays when it is empty, so its place is known. */
export const metricGroupsOf = (metrics: readonly Metric[]): MetricGroup[] =>
	GROUPS.map((group) => ({
		...group,
		metrics: metrics.filter((metric) => metric.scorer === group.scorer),
	}));

/** The metric of the address, or the first one when it is gone or was never chosen. */
export const chosenMetricOf = (
	metrics: readonly Metric[],
	metricId: string | undefined,
): Metric | undefined =>
	metrics.find((metric) => metric.id === metricId) ?? metrics[0];
