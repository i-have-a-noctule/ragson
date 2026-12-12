import { z } from "zod";

export const PROMPTS_TABS = ["approaches", "evaluators"] as const;

export type PromptsTab = (typeof PROMPTS_TABS)[number];

export const DEFAULT_PROMPTS_TAB: PromptsTab = "approaches";

export const PROMPTS_TAB_TITLES: Record<PromptsTab, string> = {
	approaches: "Answer approaches",
	evaluators: "Evaluators",
};

export const promptsSearchSchema = z.object({
	tab: z.enum(PROMPTS_TABS).optional().catch(undefined),
});

export type PromptsSearch = z.infer<typeof promptsSearchSchema>;

export const isPromptsTab = (value: string): value is PromptsTab =>
	PROMPTS_TABS.some((tab) => tab === value);
