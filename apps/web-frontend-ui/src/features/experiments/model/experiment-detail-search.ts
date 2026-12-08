import { z } from "zod";
import { RESULT_VIEW_IDS } from "./result-views";

// The pair a duel drawer shows: the row contender, then the column contender.
const DUEL_SEPARATOR = "~";

export const experimentDetailSearchSchema = z.object({
	baseline: z.string().optional(),
	tie: z.enum(["latency", "cost"]).optional().catch(undefined),
	duel: z.string().min(1).optional().catch(undefined),
	view: z.enum(RESULT_VIEW_IDS).optional().catch(undefined),
	metric: z.string().min(1).optional().catch(undefined),
	question: z.string().min(1).optional().catch(undefined),
	contender: z.string().min(1).optional().catch(undefined),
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
