import type { StoredEvaluator } from "@/features/evaluators";
import {
	ENRICHMENT_COPY,
	type EnrichmentStep,
	type EnrichmentTechnique,
} from "@/features/strategies";
import { formatPercent } from "@/shared/lib/format";
import { orderByCategory } from "./case-verdicts";
import { customMetricLabel } from "./custom-metrics";
import type {
	EvaluationCaseResult,
	Experiment,
	RAGResult,
	ScoringRule,
	StrategyRun,
} from "./experiment-types";
import { formatMetricValue, metricLabelOf } from "./metric-displays";
import { isRightAnswer, qualityOf } from "./run-quality";

export type QuestionVerdict =
	"correct" | "wrong" | "not_judged" | "failed" | "pending";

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
	/** The quality of each contender's answer in [0, 1]; null when it has none. */
	scores: Record<string, number | null>;
}

export function questionRows(
	experiment: Pick<Experiment, "cases" | "contenders">,
	rule: ScoringRule,
): QuestionRow[] {
	return orderByCategory(experiment.cases).map((caseResult) => {
		const runOf = (contenderId: string) =>
			caseResult.runs.find((run) => run.contender_id === contenderId);
		return {
			caseId: caseResult.case.case_id,
			question: caseResult.case.question,
			category: caseResult.category ?? null,
			verdicts: Object.fromEntries(
				experiment.contenders.map((contender) => [
					contender.contender_id,
					verdictOf(runOf(contender.contender_id), rule),
				]),
			),
			scores: Object.fromEntries(
				experiment.contenders.map((contender) => {
					const run = runOf(contender.contender_id);
					return [contender.contender_id, run ? qualityOf(run, rule) : null];
				}),
			),
		};
	});
}

export const QUESTION_FILTER_IDS = [
	"all",
	"disagree",
	"baseline_not_right",
	"nobody_right",
] as const;

export type QuestionFilter = (typeof QUESTION_FILTER_IDS)[number];

export const QUESTION_FILTERS: readonly {
	id: QuestionFilter;
	label: string;
}[] = [
	{ id: "all", label: "All" },
	{ id: "disagree", label: "Contenders disagree" },
	{ id: "baseline_not_right", label: "Baseline not right" },
	{ id: "nobody_right", label: "Nobody right" },
];

export const QUESTION_ORDER_IDS = ["testset", "hardest"] as const;

export type QuestionOrder = (typeof QUESTION_ORDER_IDS)[number];

export const QUESTION_ORDERS: readonly { id: QuestionOrder; label: string }[] =
	[
		{ id: "testset", label: "Testset order" },
		{ id: "hardest", label: "Hardest first" },
	];

const isRight = (verdict: QuestionVerdict | undefined) => verdict === "correct";

export function filterQuestionRows(
	rows: readonly QuestionRow[],
	filter: QuestionFilter,
	baselineContenderId: string | null,
): QuestionRow[] {
	if (filter === "disagree")
		return rows.filter((row) => new Set(Object.values(row.verdicts)).size > 1);
	if (filter === "baseline_not_right")
		return rows.filter(
			(row) =>
				baselineContenderId !== null &&
				row.verdicts[baselineContenderId] !== "pending" &&
				!isRight(row.verdicts[baselineContenderId]),
		);
	if (filter === "nobody_right")
		return rows.filter(
			(row) =>
				!Object.values(row.verdicts).some(
					(verdict) => isRight(verdict) || verdict === "pending",
				),
		);
	return [...rows];
}

/** The mean quality of a question over its contenders; an answer with no quality counts as 0. */
const easeOf = (row: QuestionRow) => {
	const scores = Object.values(row.scores);
	return scores.length
		? scores.reduce<number>((total, score) => total + (score ?? 0), 0) /
				scores.length
		: 0;
};

export function orderQuestionRows(
	rows: readonly QuestionRow[],
	order: QuestionOrder,
): QuestionRow[] {
	if (order === "testset") return [...rows];
	return [...rows].sort((first, second) => easeOf(first) - easeOf(second));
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
	/** The chunk the search found, when the model read a larger parent instead. */
	matchedText: string | null;
}

export interface StageTimeRow {
	component: string;
	milliseconds: number;
}

export interface EnrichmentStepView {
	technique: EnrichmentTechnique;
	label: string;
	detail: string;
	milliseconds: number;
}

export interface EnrichmentView {
	steps: EnrichmentStepView[];
	searchQueries: readonly string[];
	rootFolders: readonly string[];
	isRouteWidened: boolean;
	milliseconds: number;
}

export interface InspectedRun {
	verdict: QuestionVerdict;
	answer: string | null;
	runError: string | null;
	judgeRows: ScoreRow[];
	evaluatorRows: ScoreRow[];
	metricRows: ScoreRow[];
	passages: PassageRow[];
	stageTimes: StageTimeRow[];
	enrichment: EnrichmentView | null;
	latencyMs: number | null;
	costUsd: number | null;
	isCostEstimated: boolean;
}

function scoreText(metric: string, value: number | null | undefined) {
	return value == null ? null : formatMetricValue(metric, value);
}

function scoreRowOf(
	run: StrategyRun,
	metric: string,
	value: number | null | undefined,
): ScoreRow {
	const evaluation = run.evaluation;
	return {
		metric,
		label: metricLabelOf(metric),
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

export const NOT_APPLICABLE_TEXT = "Not applicable";

/** One row per custom evaluator: a percentage, Not applicable with its reason, or the error of its call. */
export function evaluatorRowsOf(
	run: StrategyRun,
	evaluators: readonly StoredEvaluator[],
): ScoreRow[] {
	const evaluation = run.evaluation;
	if (!evaluation) return [];
	const customErrors = evaluation.custom_metric_errors ?? {};
	return Object.entries(evaluation.custom_metrics ?? {}).map(
		([metric, value]) => ({
			metric,
			label: customMetricLabel(metric, evaluators),
			text: value == null ? NOT_APPLICABLE_TEXT : formatPercent(value),
			reason: evaluation.custom_metric_reasons?.[metric] ?? null,
			error: customErrors[metric] ?? null,
		}),
	);
}

const WHOLE_INDEX = "the whole index";
const QUERY_SEPARATOR = " · ";

const enrichmentStepView = (step: EnrichmentStep): EnrichmentStepView => ({
	technique: step.technique,
	label: ENRICHMENT_COPY[step.technique].label,
	detail:
		step.technique === "routing"
			? step.root_folders?.join(", ") || WHOLE_INDEX
			: step.search_queries.join(QUERY_SEPARATOR),
	milliseconds: step.latency_ms,
});

/** What query enrichment did on one answer, or null when the contender searched the question as asked. */
export function enrichmentView(result: RAGResult): EnrichmentView | null {
	const enrichment = result.enrichment;
	if (!enrichment) return null;
	const steps = (enrichment.steps ?? []).map(enrichmentStepView);
	return {
		steps,
		searchQueries: enrichment.search_queries,
		rootFolders: enrichment.root_folders ?? [],
		isRouteWidened: enrichment.route_widened ?? false,
		milliseconds: steps.reduce((total, step) => total + step.milliseconds, 0),
	};
}

export function inspectedRun(
	caseResult: EvaluationCaseResult,
	contenderId: string,
	rule: ScoringRule,
	evaluators: readonly StoredEvaluator[] = [],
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
		evaluatorRows: evaluatorRowsOf(run, evaluators),
		metricRows: metricRowsOf(run, measured),
		passages: (result?.chunks ?? []).map((chunk) => ({
			chunkId: chunk.chunk_id,
			sourcePath: chunk.concept_path,
			score: chunk.score,
			text: chunk.text,
			matchedText:
				chunk.signals.matched_text === chunk.text
					? null
					: (chunk.signals.matched_text ?? null),
		})),
		stageTimes: Object.entries(result?.latency_breakdown ?? {})
			.map(([component, milliseconds]) => ({ component, milliseconds }))
			.sort((first, second) => second.milliseconds - first.milliseconds),
		enrichment: result ? enrichmentView(result) : null,
		latencyMs: result?.latency_ms ?? null,
		costUsd: result?.token_usage.cost_usd ?? null,
		isCostEstimated: result?.token_usage.cost_is_estimated ?? false,
	};
}
