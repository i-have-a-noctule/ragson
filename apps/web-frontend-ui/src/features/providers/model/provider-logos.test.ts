import { expect, test } from "vitest";

import { modelLogo } from "./provider-logos";

test("uses the mark of the maker that the model id names", () => {
	expect(modelLogo("openai/text-embedding-3-small")?.file).toBe("openai.svg");
	expect(modelLogo("meta-llama/llama-4", "openrouter")?.file).toBe("meta.svg");
});

test("falls back to the provider mark, or to none", () => {
	expect(modelLogo("text-embedding-3-small", "openai")?.file).toBe(
		"openai.svg",
	);
	expect(modelLogo("unknown-maker/model", "groq")?.file).toBe("groq.svg");
	expect(modelLogo("text-embedding-3-small")).toBeNull();
});
