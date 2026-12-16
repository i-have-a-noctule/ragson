import { expect, test } from "vitest";
import { mcpSearchSchema } from "./mcp-search";

test("keeps a known tab and host and drops anything else", () => {
	expect(
		mcpSearchSchema.parse({ tab: "tools", agent: "codex", host: "cursor" }),
	).toEqual({
		tab: "tools",
		agent: "codex",
		host: "cursor",
	});
	expect(mcpSearchSchema.parse({ tab: "nope", host: "nope" })).toEqual({
		tab: undefined,
		host: undefined,
	});
});
