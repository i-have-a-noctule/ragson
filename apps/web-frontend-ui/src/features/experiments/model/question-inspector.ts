import { formatScore } from "@/shared/lib/format";
import { orderByCategory } from "./case-verdicts";
import type {
	EvaluationCaseResult,
	Experiment,
	StrategyRun,
} from "./experiment-types";
import {
	formatColumnValue,
	SCOREBOARD_GROUPS,
	type ScoreboardColumn,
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
	/** One verdict per contender, by contender id. */
	verdicts: Record<string, QuestionVerdict>;
}

/** Every question of the experiment, grouped by category, with the verdict of each contender. */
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

const SCOREBOARD_COLUMNS_BY_METRIC = new Map<string, ScoreboardColumn>(
	SCOREBOARD_GROUPS.flatMap((group) => group.columns)
		.filter((scoreColumn) => scoreColumn.statistic === "mean")
		.map((scoreColumn) => [scoreColumn.metric, scoreColumn]),
);

function scoreText(metric: string, value: number | null | undefined) {
	if (value == null) return null;
	const scoreColumn = SCOREBOARD_COLUMNS_BY_METRIC.get(metric);
	return scoreColumn
		? formatColumnValue(scoreColumn, value)
		: formatScore(value);
}

function scoreRowOf(
	run: StrategyRun,
	metric: string,
	value: number | null | undefined,
): ScoreRow {
	const evaluation = run.evaluation;
	return {
		metric,
		label: SCOREBOARD_COLUMNS_BY_METRIC.get(metric)?.label ?? metric,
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

/** Everything one contender did on one question: the answer, every score with its reason, the passages and the time. */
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
		judgeRows: run.evaluation
			? JUDGE_CRITERIA.filter(
					(criterion) =>
						measured.has(criterion) ||
						run.evaluation?.metric_errors?.[criterion],
				).map((criterion) =>
					scoreRowOf(run, criterion, measured.get(criterion)),
				)
			: [],
		metricRows: [...measured.entries()]
			.filter(([metric]) => !JUDGE_CRITERION_SET.has(metric))
			.map(([metric, value]) => scoreRowOf(run, metric, value)),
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
