import { z } from "zod";
import { PRICE_AXIS_IDS } from "./quality-frontier";
import { QUESTION_FILTER_IDS, QUESTION_ORDER_IDS } from "./question-inspector";
import { RESULT_VIEW_IDS } from "./result-views";

// The pair a duel drawer shows: the row contender, then the column contender.
const DUEL_SEPARATOR = "~";

export const experimentDetailSearchSchema = z.object({
	baseline: z.string().optional(),
	tie: z.enum(["latency", "cost"]).optional().catch(undefined),
	duel: z.string().min(1).optional().catch(undefined),
	view: z.enum(RESULT_VIEW_IDS).optional().catch(undefined),
	metric: z.string().min(1).optional().catch(undefined),
	axis: z.enum(PRICE_AXIS_IDS).optional().catch(undefined),
	questions: z.enum(QUESTION_FILTER_IDS).optional().catch(undefined),
	order: z.enum(QUESTION_ORDER_IDS).optional().catch(undefined),
	/** The question whose answers the Compare drawer shows. */
	question: z.string().min(1).optional().catch(undefined),
});

export type ExperimentDetailSearch = z.infer<
	typeof experimentDetailSearchSchema
>;

export const duelKey = (firstId: string, secondId: string) =>
	`${firstId}${DUEL_SEPARATOR}${secondId}`;

/** The two contender ids of a duel key, or null when the key does not name two of them. */
export function duelPair(
	key: string | undefined,
	contenderIds: readonly string[],
): [string, string] | null {
	const [firstId, secondId, ...rest] = key?.split(DUEL_SEPARATOR) ?? [];
	const isPair =
		rest.length === 0 &&
		firstId !== secondId &&
		contenderIds.includes(firstId) &&
		contenderIds.includes(secondId);
	return isPair ? [firstId, secondId] : null;
}
