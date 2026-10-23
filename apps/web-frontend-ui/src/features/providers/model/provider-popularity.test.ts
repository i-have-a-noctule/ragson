import { expect, test } from "vitest";

import {
	byProviderPopularity,
	isFromCreator,
	modelCreatorOf,
	modelCreatorsOf,
	modelForMaker,
} from "./provider-popularity";
import type { ProviderModelOption, ProviderType } from "./provider-types";

const option = (model: string): ProviderModelOption => ({
	model,
	capability: "llm",
	source: "live",
});

test("the most used providers come first", () => {
	expect(
		byProviderPopularity<ProviderType>(
			["local", "voyage", "gemini", "anthropic", "openrouter", "openai"],
			(providerType) => providerType,
		),
	).toEqual(["openai", "anthropic", "openrouter", "gemini", "voyage", "local"]);
});

test("a routed model id names its creator", () => {
	expect(modelCreatorOf("anthropic/claude-opus-5.5")).toBe("anthropic");
	expect(modelCreatorOf("gpt-5")).toBeNull();
	expect(modelCreatorOf("~perplexity/pplx-decider-latest")).toBe("perplexity");
});

test("creators are listed by popularity, then by how many models they have", () => {
	const options = [
		option("qwen/qwen3-max"),
		option("zeta/a"),
		option("acme/a"),
		option("acme/b"),
		option("anthropic/claude-opus-5.5"),
		option("openai/gpt-5"),
		option("gpt-5-mini"),
	];
	expect(modelCreatorsOf(options)).toEqual([
		"openai",
		"anthropic",
		"qwen",
		"acme",
		"zeta",
	]);
});

test("filtering by creator keeps every option when none is chosen", () => {
	expect(isFromCreator(option("openai/gpt-5"), "openai")).toBe(true);
	expect(isFromCreator(option("anthropic/claude-opus-5.5"), "openai")).toBe(
		false,
	);
	expect(isFromCreator(option("gpt-5"), null)).toBe(true);
});

test("choosing a maker switches to its first listed model", () => {
	const options = [
		option("anthropic/claude-opus-5.5"),
		option("anthropic/claude-sonnet-5.5"),
		option("openai/gpt-6-luna"),
	];
	expect(modelForMaker("openai/gpt-6-luna", "anthropic", options)).toBe(
		"anthropic/claude-opus-5.5",
	);
	expect(
		modelForMaker("anthropic/claude-sonnet-5.5", "anthropic", options),
	).toBe("anthropic/claude-sonnet-5.5");
	expect(modelForMaker("openai/gpt-6-luna", null, options)).toBe(
		"openai/gpt-6-luna",
	);
	expect(modelForMaker("openai/gpt-6-luna", "qwen", options)).toBe(
		"openai/gpt-6-luna",
	);
});
