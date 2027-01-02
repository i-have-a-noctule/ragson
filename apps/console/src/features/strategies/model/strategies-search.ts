import { z } from "zod";

const ARCHITECTURE_VIEWS = ["settings", "explain", "tools"] as const;

// The catalog decides which architectures exist, so an unknown one falls back to the first.
export const strategiesSearchSchema = z.object({
	architecture: z.string().optional().catch(undefined),
	view: z.enum(ARCHITECTURE_VIEWS).optional().catch(undefined),
});

export type StrategiesSearch = z.infer<typeof strategiesSearchSchema>;
export type ArchitectureView = (typeof ARCHITECTURE_VIEWS)[number];

export const isArchitectureView = (value: string): value is ArchitectureView =>
	ARCHITECTURE_VIEWS.some((view) => view === value);
