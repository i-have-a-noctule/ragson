import { z } from "zod";

// The catalog decides which architectures exist, so an unknown one falls back to the first.
export const strategiesSearchSchema = z.object({
	architecture: z.string().optional().catch(undefined),
	view: z.enum(["settings", "explain"]).optional().catch(undefined),
});

export type StrategiesSearch = z.infer<typeof strategiesSearchSchema>;
export type ArchitectureView = NonNullable<StrategiesSearch["view"]>;
