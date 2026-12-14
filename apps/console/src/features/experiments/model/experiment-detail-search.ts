import { z } from "zod";
import { PRICE_AXIS_IDS } from "./price-chart";
import { QUESTION_FILTER_IDS, QUESTION_ORDER_IDS } from "./question-inspector";
import { RESULT_VIEW_IDS } from "./result-views";

// The pair a duel drawer shows: the row contender, then the column contender.
const DUEL_SEPARATOR = "~";

export const experimentDetailSearchSchema = z.object({
	/** The other experiment of a two-experiment comparison; the baseline is always a contender. */
	compare: z.string().min(1).optional().catch(undefined),
	/** Where Back returns: the test set editor that opened this screen. */
	fromTestset: z.string().min(1).optional().catch(undefined),
	/** The knowledge base filter of the Experiments list, kept for Back. */
	knowledgeBase: z.string().min(1).optional().catch(undefined),
	tie: z.enum(["latency", "cost"]).optional().catch(undefined),
	duel: z.string().min(1).optional().catch(undefined),
	view: z.enum(RESULT_VIEW_IDS).optional().catch(undefined),
	metric: z.string().min(1).optional().catch(undefined),
	axis: z.enum(PRICE_AXIS_IDS).optional().catch(undefined),
	questions: z.enum(QUESTION_FILTER_IDS).optional().catch(undefined),
	order: z.enum(QUESTION_ORDER_IDS).optional().catch(undefined),
	/** The question whose answers the Compare drawer shows. */
	question: z.string().min(1).optional().catch(undefined),
	/** The metric, or the winner pick, that the metric explainer drawer shows. */
	explain: z.string().min(1).optional().catch(undefined),
	/** The Re-score drawer is open. */
	rescore: z.literal(1).optional().catch(undefined),
});

export type ExperimentDetailSearch = z.infer<
	typeof experimentDetailSearchSchema
>;

/** The audit of one answer keeps the Questions filters and the origin of the experiment, for Back. */
export const AUDIT_TABS = ["output", "input", "dropped", "raw"] as const;
export type AuditTab = (typeof AUDIT_TABS)[number];

export const runAuditSearchSchema = experimentDetailSearchSchema
	.pick({
		fromTestset: true,
		knowledgeBase: true,
		questions: true,
		order: true,
	})
	.extend({
		contender: z.string().min(1).optional().catch(undefined),
		stage: z.coerce.number().int().min(0).optional().catch(undefined),
		tab: z.enum(AUDIT_TABS).optional().catch(undefined),
	});

export type RunAuditSearch = z.infer<typeof runAuditSearchSchema>;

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
