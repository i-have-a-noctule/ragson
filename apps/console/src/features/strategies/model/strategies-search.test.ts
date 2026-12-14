import { expect, test } from "vitest";

import { strategiesSearchSchema } from "./strategies-search";

test("keeps an architecture name for the catalog to check", () => {
	expect(strategiesSearchSchema.parse({ architecture: "agentic" })).toEqual({
		architecture: "agentic",
	});
	expect(strategiesSearchSchema.parse({ architecture: 7 })).toEqual({
		architecture: undefined,
	});
	expect(strategiesSearchSchema.parse({})).toEqual({});
});

test("keeps a known view and drops anything else", () => {
	expect(strategiesSearchSchema.parse({ view: "settings" })).toEqual({
		view: "settings",
	});
	expect(strategiesSearchSchema.parse({ view: "explain" })).toEqual({
		view: "explain",
	});
	expect(strategiesSearchSchema.parse({ view: "calls" })).toEqual({
		view: undefined,
	});
});
