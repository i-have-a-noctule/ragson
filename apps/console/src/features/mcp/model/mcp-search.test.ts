import { expect, test } from "vitest";
import { mcpSearchSchema } from "./mcp-search";

test("keeps a known tab and host and drops anything else", () => {
	expect(
		mcpSearchSchema.parse({
			tab: "capabilities",
			agent: "codex",
			host: "cursor",
		}),
	).toEqual({
		tab: "capabilities",
		agent: "codex",
		host: "cursor",
	});
	expect(mcpSearchSchema.parse({ tab: "nope", host: "nope" })).toEqual({
		tab: undefined,
		host: undefined,
	});
});

test("a link to a retired tab opens Capabilities", () => {
	expect(mcpSearchSchema.parse({ tab: "tools" }).tab).toBe("capabilities");
	expect(mcpSearchSchema.parse({ tab: "examples" }).tab).toBe("capabilities");
	expect(mcpSearchSchema.parse({}).tab).toBeUndefined();
});
