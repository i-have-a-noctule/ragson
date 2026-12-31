import { hasEstimatedCost } from "./estimated-cost";
import type {
	EvaluationCaseResult,
	RivalrySummary,
	ScoringRule,
	StrategyRun,
	TieBreak,
} from "./experiment-types";
import { qualityOf } from "./run-quality";
import { QUALITY_MARGIN } from "./win-rate-matrix";

export interface TieSide {
	contenderId: string;
	quality: number;
	latencyMs: number;
	costUsd: number;
	isCostEstimated: boolean;
}

/** Two equally good answers to one question, where the faster one is not the cheaper one. */
export interface TieExample {
	key: string;
	question: string;
	sides: [TieSide, TieSide];
	/** The contender that takes the case under each rule. */
	winners: Record<TieBreak, string>;
}

// The server rounds a gap before it compares, so a gap of exactly the margin is not a tie.
const GAP_DECIMALS = 6;
const isTie = (first: number, second: number) =>
	Number(Math.abs(first - second).toFixed(GAP_DECIMALS)) < QUALITY_MARGIN;

function sideOf(run: StrategyRun, rule: ScoringRule): TieSide | null {
	const quality = qualityOf(run, rule);
	const costUsd = run.result?.token_usage.cost_usd;
	if (quality === null || !run.result || costUsd == null) return null;
	return {
		contenderId: run.contender_id,
		quality,
		latencyMs: run.result.latency_ms,
		costUsd,
		isCostEstimated: hasEstimatedCost(run),
	};
}

/** The ties of an experiment whose winner changes with the tie-break, the best answers first. */
export function tieExamplesOf(
	cases: readonly EvaluationCaseResult[],
	rule: ScoringRule,
): TieExample[] {
	const examples = cases.flatMap(({ case: evaluationCase, runs }) => {
		const sides = runs.flatMap((run) => sideOf(run, rule) ?? []);
		return sides.flatMap((first, position) =>
			sides.slice(position + 1).flatMap((second): TieExample[] => {
				if (!isTie(first.quality, second.quality)) return [];
				if (
					first.latencyMs === second.latencyMs ||
					first.costUsd === second.costUsd
				)
					return [];
				const faster = first.latencyMs < second.latencyMs ? first : second;
				const cheaper = first.costUsd < second.costUsd ? first : second;
				if (faster === cheaper) return [];
				return [
					{
						key: `${evaluationCase.case_id}|${first.contenderId}|${second.contenderId}`,
						question: evaluationCase.question,
						sides: [first, second],
						winners: {
							latency: faster.contenderId,
							cost: cheaper.contenderId,
						},
					},
				];
			}),
		);
	});
	const qualitySum = ({ sides: [first, second] }: TieExample) =>
		first.quality + second.quality;
	return examples.sort(
		(first, second) => qualitySum(second) - qualitySum(first),
	);
}

/** How many comparisons the tie-break decides, of all the judged ones. */
export const tieTotalsOf = (rivalries: readonly RivalrySummary[]) =>
	rivalries.reduce(
		(totals, rivalry) => ({
			ties: totals.ties + rivalry.shared - rivalry.decided_by_answer,
			shared: totals.shared + rivalry.shared,
		}),
		{ ties: 0, shared: 0 },
	);

export const TIE_MEANING: Record<ScoringRule, string> = {
	judge: "less than 10 points apart",
	gates: "both pass or both fail the checks",
};
