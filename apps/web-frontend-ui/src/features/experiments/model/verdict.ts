import { formatSeconds } from "@/shared/lib/format";
import type {
	ContenderOutcome,
	ScoringRule,
	Verdict,
} from "./experiment-types";

/** The verdict row of a contender the verdict names, or null. */
export const outcomeOf = (
	verdict: Pick<Verdict, "rows">,
	contenderId: string | null | undefined,
): ContenderOutcome | null =>
	verdict.rows.find((outcome) => outcome.contender_id === contenderId) ?? null;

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
	const fastest = outcomeOf(verdict, verdict.fastest_contender_id);
	const cheapest = outcomeOf(verdict, verdict.cheapest_contender_id);
	const fastestLatency = fastest?.latency_ms ?? null;
	const cheapestCost = cheapest?.cost_usd ?? null;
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
	const best = outcomeOf(verdict, verdict.best_contender_id);
	const balanced = outcomeOf(verdict, verdict.balanced_contender_id);
	if (!best?.quality || !balanced || balanced.quality === null) return null;
	if (balanced === best)
		return `${labelOf(best)} also gives the best balance of quality, speed and cost.`;
	const prices = [
		balanced.cost_usd !== null && best.cost_usd
			? `${shareOf(balanced.cost_usd, best.cost_usd)} of its cost`
			: null,
		balanced.latency_ms !== null && best.latency_ms
			? `${shareOf(balanced.latency_ms, best.latency_ms)} of its time`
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
	const best = outcomeOf(verdict, verdict.best_contender_id);
	const baseline = outcomeOf(verdict, verdict.baseline_contender_id);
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
