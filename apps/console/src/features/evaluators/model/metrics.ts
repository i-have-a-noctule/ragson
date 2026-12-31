import {
	evaluatorSummaryOf,
	isSavedEvaluator,
	variablesSent,
} from "./evaluator-form";
import { placeholdersOf } from "./evaluator-placeholders";
import type { EvaluatorEntry } from "./evaluator-types";
import {
	METRIC_STAGES,
	type MetricStage,
	stageOfVariables,
} from "./metric-stages";
import { promptSegments, variableLabel } from "./prompt-variables";
import type { MetricInputText, SampleAnswerId } from "./sample-answers";

/** Who gives the score. */
export type MetricScorer =
	"judge" | "written_by_you" | "ready_made" | "formula" | "small_model";

/** When an experiment uses the metric. */
export type MetricRun = "always" | "by_default" | "when_picked" | "just_grep";

export interface MetricScore {
	value: number;
	/** Why this sample answer gets this value. */
	reason: string;
}

export interface MetricExample {
	inputs: readonly MetricInputText[];
	score: MetricScore;
}

/** How a metric without a prompt gets its score, and what the score means. */
export interface MetricMeasurement {
	goodMeaning: string;
	examples: Record<SampleAnswerId, MetricExample>;
	formatValue: (value: number) => string;
}

/** Everything that scores an answer is one metric, whoever gives the score. */
export interface Metric {
	id: string;
	label: string;
	/** What the metric tells about an answer, as one short question. */
	question: string;
	/** What is wrong with an answer that gets a bad score. */
	badMeaning: string;
	stage: MetricStage;
	scorer: MetricScorer;
	cost: string;
	runs: MetricRun;
	better: "higher" | "lower";
	/** None for a metric that a prompt scores: the prompt says when an answer passes. */
	measurement: MetricMeasurement | null;
}

export const SCORER_NAMES: Record<MetricScorer, string> = {
	judge: "AI with a prompt",
	written_by_you: "AI with your prompt",
	ready_made: "AI with a prompt",
	formula: "Formula",
	small_model: "Small AI model",
};

/** What the table says about the moment a metric runs, and what the user can do about it. */
export const METRIC_RUN_TEXTS: Record<
	MetricRun,
	{ label: string; hint: string | null }
> = {
	always: { label: "In every experiment", hint: null },
	by_default: {
		label: "In every experiment",
		hint: "You can turn it off",
	},
	when_picked: {
		label: "Only if you pick it",
		hint: "Pick it in New experiment",
	},
	just_grep: {
		label: "Only with Just grep",
		hint: "The architecture that searches the files with tools",
	},
};

const EVALUATOR_COST = "1 AI call per answer";

/** A rule names a variable in backticks; in a sentence of the table it is a plain word. */
const plainRule = (rule: string, variableNames: readonly string[]): string =>
	promptSegments(rule, "reference", variableNames)
		.map((segment) =>
			segment.kind === "text" ? segment.text : variableLabel(segment.name),
		)
		.join("");

export const metricOfEvaluator = (evaluator: EvaluatorEntry): Metric => ({
	id: evaluator.evaluator_id,
	label: evaluator.name,
	question: evaluatorSummaryOf(evaluator),
	badMeaning: plainRule(
		evaluator.fail_criterion,
		variablesSent(evaluator.instruction),
	),
	stage: stageOfVariables(placeholdersOf(evaluator.instruction)),
	scorer: isSavedEvaluator(evaluator) ? "written_by_you" : "ready_made",
	cost: EVALUATOR_COST,
	runs: "when_picked",
	better: "higher",
	measurement: null,
});

const SCORER_RANK: Record<MetricScorer, number> = {
	judge: 0,
	written_by_you: 1,
	ready_made: 2,
	formula: 3,
	small_model: 3,
};

/** The metrics by step of the pipeline. In a step, the judge comes first, then the user's own metrics. */
export const metricsInOrder = (metrics: readonly Metric[]): Metric[] =>
	METRIC_STAGES.flatMap(({ stage }) =>
		metrics
			.filter((metric) => metric.stage === stage)
			.sort(
				(left, right) => SCORER_RANK[left.scorer] - SCORER_RANK[right.scorer],
			),
	);
