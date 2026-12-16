import { expect, test } from "vitest";
import { installWayOf } from "./connect-agent-search";
import { MCP_HOSTS } from "./mcp-hosts";

const hostOf = (id: string) => {
	const host = MCP_HOSTS.find((candidate) => candidate.id === id);
	if (!host) throw new Error(`No host ${id}`);
	return host;
};

test("the prompt is the default way for a host that installs from a prompt", () => {
	expect(installWayOf(hostOf("claude-code"), undefined)).toBe("prompt");
	expect(installWayOf(hostOf("claude-code"), "manual")).toBe("manual");
});

test("a host that cannot change its own config always takes the manual way", () => {
	expect(installWayOf(hostOf("claude-desktop"), undefined)).toBe("manual");
	expect(installWayOf(hostOf("claude-desktop"), "prompt")).toBe("manual");
});
