import { z } from "zod";

import { DEFAULT_INDEX_ID } from "@/features/knowledge-bases";
import { STRATEGY_NAMES, type StrategyName } from "@/features/strategies";

// A missing choice means the default: every architecture, every ingested knowledge base, and the default index.
export const playgroundSearchSchema = z.object({
	run: z.string().optional(),
	question: z.string().optional(),
	strategies: z.array(z.enum(STRATEGY_NAMES)).optional(),
	skippedKnowledgeBases: z.array(z.string()).optional(),
	indexes: z.array(z.string()).optional(),
});

export type PlaygroundSearch = z.infer<typeof playgroundSearchSchema>;

export const chosenStrategiesOf = (
	search: PlaygroundSearch,
): ReadonlySet<StrategyName> => new Set(search.strategies ?? STRATEGY_NAMES);

export const chosenIndexIdsOf = (
	search: PlaygroundSearch,
): ReadonlySet<string> => new Set(search.indexes ?? [DEFAULT_INDEX_ID]);
