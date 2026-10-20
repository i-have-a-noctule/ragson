import { expect, test } from "vitest";

import {
	chosenProviders,
	completeSelection,
	knownSelections,
	missingModelMessage,
	withoutRole,
} from "./provider-selections";

test("keeps stored selections whose connection still exists", () => {
	const stored = {
		llm: { connection_id: "openai", model: "gpt" },
		embedding: { connection_id: "deleted", model: "bge" },
		rerank: "not a selection",
		unknown_role: { connection_id: "openai", model: "gpt" },
	};
	expect(knownSelections(stored, new Set(["openai"]))).toEqual({
		llm: { connection_id: "openai", model: "gpt" },
	});
});

test("trims model ids for the request", () => {
	expect(
		chosenProviders({ llm: { connection_id: "openai", model: " gpt " } }),
	).toEqual({ llm: { connection_id: "openai", model: "gpt" } });
});

test("names the first role without a model", () => {
	expect(
		missingModelMessage({ judge_llm: { connection_id: "openai", model: " " } }),
	).toBe("Pick a model for Judge LLM or set it back to Default.");
	expect(missingModelMessage({})).toBeNull();
});

test("treats a selection without a model as incomplete", () => {
	expect(completeSelection({ connection_id: "openai", model: "" })).toBeNull();
	expect(completeSelection(undefined)).toBeNull();
});

test("removes one role", () => {
	const selections = {
		llm: { connection_id: "openai", model: "gpt" },
		rerank: { connection_id: "cohere", model: "rerank" },
	};
	expect(withoutRole(selections, "llm")).toEqual({
		rerank: { connection_id: "cohere", model: "rerank" },
	});
});
