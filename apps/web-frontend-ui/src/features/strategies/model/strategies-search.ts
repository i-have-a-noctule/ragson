import { z } from "zod";

import { isStrategyName } from "./strategy-catalog";
import type { StrategyName } from "./strategy-types";

export const strategiesSearchSchema = z.object({
	architecture: z
		.custom<StrategyName>(
			(candidate) => typeof candidate === "string" && isStrategyName(candidate),
		)
		.optional()
		.catch(undefined),
	view: z.enum(["calls", "flow", "explain"]).optional().catch(undefined),
});

export type StrategiesSearch = z.infer<typeof strategiesSearchSchema>;
export type ArchitectureView = NonNullable<StrategiesSearch["view"]>;
