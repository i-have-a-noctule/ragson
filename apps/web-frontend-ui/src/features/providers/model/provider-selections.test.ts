import { expect, test } from "vitest";

import { chosenProviders, missingModelMessage } from "./provider-selections";

test("trims model ids for the request", () => {
	expect(
		chosenProviders({ llm: { connection_id: "openai", model: " gpt " } }),
	).toEqual({ llm: { connection_id: "openai", model: "gpt" } });
});

test("names the first role without a model", () => {
	expect(
		missingModelMessage({ judge_llm: { connection_id: "openai", model: " " } }),
	).toBe("Pick a model for Evidence judge LLM or set it back to Default.");
	expect(missingModelMessage({})).toBeNull();
});
