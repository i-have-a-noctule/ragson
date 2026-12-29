import { z } from "zod";

export const evalsSearchSchema = z.object({
	/** The metric on show: a metric key, or the id of an evaluator. */
	metric: z.string().min(1).optional().catch(undefined),
	/** The metric that the explainer drawer shows. */
	explain: z.string().min(1).optional().catch(undefined),
});

export type EvalsSearch = z.infer<typeof evalsSearchSchema>;
