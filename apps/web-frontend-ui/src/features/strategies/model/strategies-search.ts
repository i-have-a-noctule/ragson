import { z } from "zod";

export const STRATEGIES_TABS = ["architectures", "metrics"] as const;

// The catalog decides which architectures exist, so an unknown one falls back to the first; the
// metric list does the same for an unknown metric.
export const strategiesSearchSchema = z.object({
	tab: z.enum(STRATEGIES_TABS).optional().catch(undefined),
	architecture: z.string().optional().catch(undefined),
	view: z.enum(["settings", "explain"]).optional().catch(undefined),
	metric: z.string().optional().catch(undefined),
});

export type StrategiesSearch = z.infer<typeof strategiesSearchSchema>;
export type ArchitectureView = NonNullable<StrategiesSearch["view"]>;
export type StrategiesTab = (typeof STRATEGIES_TABS)[number];

export const isStrategiesTab = (value: string): value is StrategiesTab =>
	STRATEGIES_TABS.some((tab) => tab === value);
