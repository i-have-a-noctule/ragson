import { z } from "zod";

export const EVALS_TABS = ["evaluators", "metrics"] as const;

export type EvalsTab = (typeof EVALS_TABS)[number];

export const DEFAULT_EVALS_TAB: EvalsTab = "evaluators";

export const EVALS_TAB_TITLES: Record<EvalsTab, string> = {
	evaluators: "Evaluators",
	metrics: "Metrics",
};

export const evalsSearchSchema = z.object({
	tab: z.enum(EVALS_TABS).optional().catch(undefined),
	/** The metric that the explainer drawer of the Metrics tab shows. */
	explain: z.string().min(1).optional().catch(undefined),
});

export type EvalsSearch = z.infer<typeof evalsSearchSchema>;

export const isEvalsTab = (value: string): value is EvalsTab =>
	EVALS_TABS.some((tab) => tab === value);
