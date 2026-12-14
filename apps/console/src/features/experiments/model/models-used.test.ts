import { expect, test } from "vitest";

import { modelsUsedRows } from "./models-used";

const provenance = (role: string, viaFallback: boolean) => ({
	role,
	connection_id: "openrouter",
	provider_type: "openrouter",
	model: "gpt-6-luna",
	via_fallback: viaFallback,
});

test("each role reads as a label with its source in words", () => {
	expect(
		modelsUsedRows([provenance("llm", false), provenance("judge_llm", true)]),
	).toEqual([
		{
			role: "llm",
			label: "LLM",
			model: "gpt-6-luna",
			connection: "openrouter",
			source: "Chosen for this role",
		},
		{
			role: "judge_llm",
			label: "Evidence judge LLM",
			model: "gpt-6-luna",
			connection: "openrouter",
			source: "Default, no model was chosen for this role",
		},
	]);
});

test("an unknown role keeps its own name", () => {
	expect(modelsUsedRows([provenance("planner", false)])[0]?.label).toBe(
		"planner",
	);
});
