import type { TieBreak } from "./experiment-types";

export const DEFAULT_TIE_BREAK: TieBreak = "latency";

export const TIE_BREAKS: readonly { id: TieBreak; label: string }[] = [
	{ id: "latency", label: "Faster wins ties" },
	{ id: "cost", label: "Cheaper wins ties" },
];
