import { formatScore } from "@/shared/lib/format";
import { orderByCategory } from "./case-verdicts";
import type {
	EvaluationCaseResult,
	Experiment,
	StrategyRun,
} from "./experiment-types";
import {
	formatColumnValue,
	MEAN_COLUMNS,
	type ScoreFormat,
} from "./scoreboard-columns";
import { isRightAnswer, qualityOf, type ScoringRule } from "./tournament";

export type QuestionVerdict =
	| "correct"
	| "wrong"
	| "not_judged"
	| "failed"
	| "pending";

export const QUESTION_VERDICT_LABELS: Record<QuestionVerdict, string> = {
	correct: "Correct",
	wrong: "Wrong",
	not_judged: "Not judged",
	failed: "Run failed",
	pending: "Not finished",
};

export const JUDGE_CRITERIA = [
	"correctness_probability",
	"answer_completeness",
	"context_faithfulness",
	"question_relevance",
] as const;

const JUDGE_CRITERION_SET: ReadonlySet<string> = new Set(JUDGE_CRITERIA);

export function verdictOf(
	run: StrategyRun | undefined,
	rule: ScoringRule,
): QuestionVerdict {
	if (!run) return "pending";
	if (run.status === "failed") return "failed";
	if (run.status !== "done") return "pending";
	if (qualityOf(run, rule) === null) return "not_judged";
	return isRightAnswer(run) ? "correct" : "wrong";
}

export interface QuestionRow {
	caseId: string;
	question: string;
	category: string | null;
	verdicts: Record<string, QuestionVerdict>;
}

export function questionRows(
	experiment: Pick<Experiment, "cases" | "contenders">,
	rule: ScoringRule,
): QuestionRow[] {
	return orderByCategory(experiment.cases).map((caseResult) => ({
		caseId: caseResult.case.case_id,
		question: caseResult.case.question,
		category: caseResult.category ?? null,
		verdicts: Object.fromEntries(
			experiment.contenders.map((contender) => [
				contender.contender_id,
				verdictOf(
					caseResult.runs.find(
						(run) => run.contender_id === contender.contender_id,
					),
					rule,
				),
			]),
		),
	}));
}

export interface ScoreRow {
	metric: string;
	label: string;
	text: string | null;
	reason: string | null;
	error: string | null;
}

export interface PassageRow {
	chunkId: string;
	sourcePath: string;
	score: number;
	text: string;
}

export interface StageTimeRow {
	component: string;
	milliseconds: number;
}

export interface InspectedRun {
	verdict: QuestionVerdict;
	answer: string | null;
	runError: string | null;
	judgeRows: ScoreRow[];
	metricRows: ScoreRow[];
	passages: PassageRow[];
	stageTimes: StageTimeRow[];
	latencyMs: number | null;
	costUsd: number | null;
}

interface MetricDisplay {
	label: string;
	format: ScoreFormat;
}

const METRICS_OUTSIDE_THE_SCOREBOARD: Record<string, MetricDisplay> = {
	citations_outside_context_count: {
		label: "Citations outside context",
		format: "count",
	},
	question_context_similarity: {
		label: "Question-context similarity",
		format: "score",
	},
	over_refusal: { label: "Over-refusal", format: "score" },
	cross_strategy_agreement: { label: "Agreement with others", format: "score" },
	tool_call_count: { label: "Tool calls", format: "count" },
	duplicate_search_count: { label: "Duplicate searches", format: "count" },
	evidence_path_score: { label: "Evidence path", format: "score" },
};

const METRIC_DISPLAYS = new Map<string, MetricDisplay>([
	...Object.entries(METRICS_OUTSIDE_THE_SCOREBOARD),
	...MEAN_COLUMNS.map((scoreColumn): [string, MetricDisplay] => [
		scoreColumn.metric,
		scoreColumn,
	]),
]);

function scoreText(metric: string, value: number | null | undefined) {
	if (value == null) return null;
	const display = METRIC_DISPLAYS.get(metric);
	return display ? formatColumnValue(display, value) : formatScore(value);
}

function scoreRowOf(
	run: StrategyRun,
	metric: string,
	value: number | null | undefined,
): ScoreRow {
	const evaluation = run.evaluation;
	return {
		metric,
		label: METRIC_DISPLAYS.get(metric)?.label ?? metric,
		text: scoreText(metric, value),
		reason: evaluation?.metric_reasons?.[metric] ?? null,
		error: evaluation?.metric_errors?.[metric] ?? null,
	};
}

function measuredMetrics(run: StrategyRun): [string, number | null][] {
	const evaluation = run.evaluation;
	if (!evaluation) return [];
	return Object.entries({
		...(evaluation.reference_free_metrics ?? {}),
		...(evaluation.reference_metrics ?? {}),
	});
}

function judgeRowsOf(
	run: StrategyRun,
	measured: ReadonlyMap<string, number | null>,
): ScoreRow[] {
	if (!run.evaluation) return [];
	const metricErrors = run.evaluation.metric_errors;
	return JUDGE_CRITERIA.filter(
		(criterion) => measured.has(criterion) || metricErrors?.[criterion],
	).map((criterion) => scoreRowOf(run, criterion, measured.get(criterion)));
}

function metricRowsOf(
	run: StrategyRun,
	measured: ReadonlyMap<string, number | null>,
): ScoreRow[] {
	return [...measured.entries()]
		.filter(([metric]) => !JUDGE_CRITERION_SET.has(metric))
		.map(([metric, value]) => scoreRowOf(run, metric, value));
}

export function inspectedRun(
	caseResult: EvaluationCaseResult,
	contenderId: string,
	rule: ScoringRule,
): InspectedRun | null {
	const run = caseResult.runs.find(
		(candidate) => candidate.contender_id === contenderId,
	);
	if (!run) return null;
	const measured = new Map(measuredMetrics(run));
	const result = run.result ?? null;
	return {
		verdict: verdictOf(run, rule),
		answer: result?.answer ?? null,
		runError: run.error ?? run.evaluation_error ?? null,
		judgeRows: judgeRowsOf(run, measured),
		metricRows: metricRowsOf(run, measured),
		passages: (result?.chunks ?? []).map((chunk) => ({
			chunkId: chunk.chunk_id,
			sourcePath: chunk.concept_path,
			score: chunk.score,
			text: chunk.text,
		})),
		stageTimes: Object.entries(result?.latency_breakdown ?? {})
			.map(([component, milliseconds]) => ({ component, milliseconds }))
			.sort((first, second) => second.milliseconds - first.milliseconds),
		latencyMs: result?.latency_ms ?? null,
		costUsd: result?.token_usage.cost_usd ?? null,
	};
}
