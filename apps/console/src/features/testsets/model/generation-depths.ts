import type { TestsetDepth } from "./testset-types";

export const DEFAULT_GENERATION_DEPTH: TestsetDepth = "balanced";

export const GENERATION_DEPTH_ORDER = [
	"quick",
	"balanced",
	"extensive",
] as const satisfies readonly TestsetDepth[];

// Counts and scenarios mirror DEPTH_PROFILES in ragson_server/agents/testset_generation/depth.py.
export const GENERATION_DEPTHS = {
	quick: {
		title: "Quick",
		meta: "10 cases on facts, exact terms and paraphrases, asked by one persona. The cheapest run.",
	},
	balanced: {
		title: "Balanced",
		meta: "30 cases. Adds multi-hop, comparative and abstract questions, asked by a new hire, a manager and an expert.",
	},
	extensive: {
		title: "Extensive",
		meta: "80 cases. Adds trust traps, six personas and five styles. The slowest and most expensive run.",
	},
} as const satisfies Record<TestsetDepth, { title: string; meta: string }>;
