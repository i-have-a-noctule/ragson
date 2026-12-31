import { estimated, formatInt } from "@/shared/lib/format";
import type { ContenderOutcome, Verdict } from "./experiment-types";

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

/** The cost of 100 answers: the mean cost of one answer is too small to read. */
export const formatCostPer100 = (costUsd: number, isEstimated = false) =>
	estimated(`$${(costUsd * QUESTIONS_PER_PRICE).toFixed(2)}`, isEstimated);

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

/** What the count columns leave out: answers without a score and rerank fallbacks. */
export function outcomeNotes(outcome: ContenderOutcome): string[] {
	return [
		outcome.unscored > 0
			? counted(outcome.unscored, "unscored answer", "unscored answers")
			: null,
		outcome.fallback_runs > 0
			? counted(outcome.fallback_runs, "rerank fallback", "rerank fallbacks")
			: null,
	].filter((note) => note !== null);
}

/** The two leaders whose quality intervals overlap, when the verdict names no winner. */
export function tooCloseLeaders(
	verdict: Verdict,
): [ContenderOutcome, ContenderOutcome] | null {
	const pair = verdict.too_close_to_call;
	if (!pair) return null;
	const first = outcomeOf(verdict, pair.first_contender_id);
	const second = outcomeOf(verdict, pair.second_contender_id);
	return first && second ? [first, second] : null;
}
