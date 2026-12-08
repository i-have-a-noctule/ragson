import { formatSeconds } from "@/shared/lib/format";
import type {
	Contender,
	EvaluationCaseResult,
	StrategyScorecard,
} from "./experiment-types";
import type { PriceAxis } from "./quality-frontier";
import { isRightAnswer, type ScoringRule } from "./tournament";

/** What one contender reached on the testset: the numbers the verdict compares. */
export interface ContenderOutcome {
	contender: Contender;
	/** The row number of the contender, from 1, as on the New experiment screen. */
	number: number;
	/** The mean judge correctness; without a judge, the share of answers that passed every check. */
	quality: number | null;
	rightAnswers: number;
	questionCount: number;
	latencyMs: number | null;
	costUsd: number | null;
}

export interface Verdict {
	/** Best quality first; a contender with no quality yet comes last. */
	rows: ContenderOutcome[];
	best: ContenderOutcome | null;
	baseline: ContenderOutcome | null;
	fastest: ContenderOutcome | null;
	cheapest: ContenderOutcome | null;
	/** The best score with BALANCE_WEIGHTS; null with fewer than two contenders. */
	balanced: ContenderOutcome | null;
}

/** The weights of the best balance: half quality, a quarter speed and a quarter cost. */
export const BALANCE_WEIGHTS = { quality: 0.5, speed: 0.25, cost: 0.25 };

const FINISHED_RUN_STATUSES = new Set(["done", "failed"]);

function outcomeOf(
	contender: Contender,
	number: number,
	cases: readonly EvaluationCaseResult[],
	scorecard: StrategyScorecard | undefined,
	rule: ScoringRule,
): ContenderOutcome {
	const runs = cases.flatMap((caseResult) =>
		caseResult.runs.filter(
			(run) => run.contender_id === contender.contender_id,
		),
	);
	const finished = runs.filter((run) => FINISHED_RUN_STATUSES.has(run.status));
	const rightAnswers = finished.filter(isRightAnswer).length;
	const judgedQuality =
		scorecard?.metrics.correctness_probability?.mean ?? null;
	const passedShare = finished.length ? rightAnswers / finished.length : null;
	return {
		contender,
		number,
		quality: rule === "judge" ? judgedQuality : passedShare,
		rightAnswers,
		questionCount: cases.length,
		latencyMs: scorecard?.metrics.latency_ms?.mean ?? null,
		costUsd: scorecard?.metrics.cost_usd?.mean ?? null,
	};
}

type Measure = (outcome: ContenderOutcome) => number | null;

function extremeOf(
	outcomes: readonly ContenderOutcome[],
	measure: Measure,
	direction: "highest" | "lowest",
): ContenderOutcome | null {
	const sign = direction === "highest" ? 1 : -1;
	let extreme: ContenderOutcome | null = null;
	for (const outcome of outcomes) {
		const value = measure(outcome);
		if (value === null) continue;
		const extremeValue = extreme ? measure(extreme) : null;
		if (extremeValue === null || sign * value > sign * extremeValue)
			extreme = outcome;
	}
	return extreme;
}

/** Each value scaled from 0 for the worst to 1 for the best of the contenders. */
function scaled(
	outcomes: readonly ContenderOutcome[],
	measure: Measure,
	direction: "higher" | "lower",
): ((outcome: ContenderOutcome) => number) | null {
	const values = outcomes.map(measure);
	if (values.some((value) => value === null)) return null;
	const numbers = values.filter((value) => value !== null);
	const lowest = Math.min(...numbers);
	const highest = Math.max(...numbers);
	return (outcome) => {
		const value = measure(outcome) ?? lowest;
		if (highest === lowest) return 1;
		const share = (value - lowest) / (highest - lowest);
		return direction === "higher" ? share : 1 - share;
	};
}

/** The contender with the best weighted score; a factor some contender lacks is left out. */
function balancedOf(
	outcomes: readonly ContenderOutcome[],
): ContenderOutcome | null {
	if (outcomes.length < 2) return null;
	const factors = [
		{
			weight: BALANCE_WEIGHTS.quality,
			score: scaled(outcomes, (outcome) => outcome.quality, "higher"),
		},
		{
			weight: BALANCE_WEIGHTS.speed,
			score: scaled(outcomes, (outcome) => outcome.latencyMs, "lower"),
		},
		{
			weight: BALANCE_WEIGHTS.cost,
			score: scaled(outcomes, (outcome) => outcome.costUsd, "lower"),
		},
	].flatMap(({ weight, score }) => (score ? [{ weight, score }] : []));
	if (factors.length === 0) return null;
	return extremeOf(
		outcomes,
		(outcome) =>
			factors.reduce(
				(total, factor) => total + factor.weight * factor.score(outcome),
				0,
			),
		"highest",
	);
}

export function verdictOf(
	contenders: readonly Contender[],
	cases: readonly EvaluationCaseResult[],
	scorecards: readonly StrategyScorecard[],
	baselineContenderId: string | null | undefined,
	rule: ScoringRule,
): Verdict {
	const outcomes = contenders.map((contender, position) =>
		outcomeOf(
			contender,
			position + 1,
			cases,
			scorecards.find(
				(scorecard) => scorecard.contender_id === contender.contender_id,
			),
			rule,
		),
	);
	const rows = [...outcomes].sort(
		(first, second) => (second.quality ?? -1) - (first.quality ?? -1),
	);
	return {
		rows,
		best: rows[0]?.quality == null ? null : rows[0],
		baseline:
			outcomes.find(
				(outcome) => outcome.contender.contender_id === baselineContenderId,
			) ??
			outcomes[0] ??
			null,
		fastest: extremeOf(outcomes, (outcome) => outcome.latencyMs, "lowest"),
		cheapest: extremeOf(outcomes, (outcome) => outcome.costUsd, "lowest"),
		balanced: balancedOf(outcomes),
	};
}

const PERCENT = 100;
const QUESTIONS_PER_PRICE = 100;

/** A quality to one decimal place, so close contenders do not read as equal. */
export const formatQuality = (fraction: number) =>
	`${(fraction * PERCENT).toFixed(1)}%`;

/** A quality difference in points, with its sign. */
export const formatPoints = (difference: number) =>
	`${difference >= 0 ? "+" : "-"}${Math.abs(difference * PERCENT).toFixed(1)} pts`;

/** The cost of 100 answers: the mean cost of one answer is too small to read. */
export const formatCostPer100 = (costUsd: number) =>
	`$${(costUsd * QUESTIONS_PER_PRICE).toFixed(2)}`;

const shareOf = (part: number, whole: number) =>
	`${Math.round((part / whole) * PERCENT)}%`;

export interface VerdictText {
	headline: string;
	details: string[];
}

function speedAndCostText(
	verdict: Verdict,
	labelOf: (outcome: ContenderOutcome) => string,
): string[] {
	const { fastest, cheapest } = verdict;
	const fastestLatency = fastest?.latencyMs ?? null;
	const cheapestCost = cheapest?.costUsd ?? null;
	if (
		fastest &&
		fastest === cheapest &&
		fastestLatency !== null &&
		cheapestCost !== null
	)
		return [
			`${labelOf(fastest)} is the fastest and the cheapest (${formatSeconds(fastestLatency)} and ${formatCostPer100(cheapestCost)} per 100 questions).`,
		];
	return [
		fastest && fastestLatency !== null
			? `${labelOf(fastest)} is the fastest (${formatSeconds(fastestLatency)}).`
			: null,
		cheapest && cheapestCost !== null
			? `${labelOf(cheapest)} costs the least (${formatCostPer100(cheapestCost)} per 100 questions).`
			: null,
	].filter((sentence) => sentence !== null);
}

function balanceText(
	verdict: Verdict,
	labelOf: (outcome: ContenderOutcome) => string,
): string | null {
	const { best, balanced } = verdict;
	if (!best?.quality || !balanced || balanced.quality === null) return null;
	if (balanced === best)
		return `${labelOf(best)} also gives the best balance of quality, speed and cost.`;
	const prices = [
		balanced.costUsd !== null && best.costUsd
			? `${shareOf(balanced.costUsd, best.costUsd)} of its cost`
			: null,
		balanced.latencyMs !== null && best.latencyMs
			? `${shareOf(balanced.latencyMs, best.latencyMs)} of its time`
			: null,
	].filter((price) => price !== null);
	if (prices.length === 0) return null;
	return `For a balance of quality, speed and cost, ${labelOf(balanced)} keeps ${shareOf(balanced.quality, best.quality)} of the quality of ${labelOf(best)} for ${prices.join(" and ")}.`;
}

/** The verdict in plain sentences: who answers best, who is fastest and cheapest, and the balance. */
export function verdictText(
	verdict: Verdict,
	labelOf: (outcome: ContenderOutcome) => string,
	rule: ScoringRule,
): VerdictText | null {
	const { best, baseline } = verdict;
	if (!best || best.quality === null) return null;
	const bestQuality = `${formatQuality(best.quality)} ${rule === "judge" ? "correct" : "passed"}`;
	const headline =
		!baseline || baseline === best || baseline.quality === null
			? `${labelOf(best)} answers best, with ${bestQuality}.`
			: `${labelOf(best)} answers best: ${bestQuality}, ${formatPoints(best.quality - baseline.quality)} over the baseline ${labelOf(baseline)}.`;
	const balance = balanceText(verdict, labelOf);
	return {
		headline,
		details: [
			...speedAndCostText(verdict, labelOf),
			...(balance ? [balance] : []),
		],
	};
}

/** The chart compares with cost when a contender reports one, else with latency. */
export const defaultPriceAxisOf = (verdict: Verdict): PriceAxis =>
	verdict.rows.some((outcome) => outcome.costUsd !== null) ? "cost" : "latency";
