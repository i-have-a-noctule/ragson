import { expect, test } from "vitest";

import { categoryCountOf, embeddingModelCountOf } from "./setup-summary";

test("the embedding models count only models with a ready index, once each", () => {
	expect(
		embeddingModelCountOf([
			{ status: "ready", embedding_model: "text-embedding-3-small" },
			{ status: "ready", embedding_model: "text-embedding-3-small" },
			{ status: "ready", embedding_model: "bge-m3" },
			{ status: "building", embedding_model: "nomic-embed-text" },
			{ status: "failed", embedding_model: "e5-large" },
			{ status: "ready", embedding_model: null },
		]),
	).toBe(2);
});

test("the categories count each named category once and skip cases without one", () => {
	expect(
		categoryCountOf([
			{ category: "factual" },
			{ category: " factual " },
			{ category: "comparison" },
			{ category: "" },
			{ category: null },
			{},
		]),
	).toBe(2);
	expect(categoryCountOf([])).toBe(0);
});
