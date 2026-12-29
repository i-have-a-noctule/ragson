import { z } from "zod";

export const metricSearchSchema = z.object({
	/** The metric that the explainer drawer shows. */
	explain: z.string().min(1).optional().catch(undefined),
});
