import { expect, test } from "vitest";

import { strategiesSearchSchema } from "./strategies-search";

test("keeps a known architecture and drops anything else", () => {
	expect(strategiesSearchSchema.parse({ architecture: "agentic" })).toEqual({
		architecture: "agentic",
	});
	expect(strategiesSearchSchema.parse({ architecture: "unknown" })).toEqual({
		architecture: undefined,
	});
	expect(strategiesSearchSchema.parse({})).toEqual({});
});
