import { expect, test } from "vitest";
import { MCP_HOSTS } from "./mcp-hosts";

const MCP_URL = "http://localhost:8765/mcp";

test("every setup step names the server URL exactly once", () => {
	for (const step of MCP_HOSTS.flatMap((host) => host.setup)) {
		const code =
			step.kind === "command" ? step.command(MCP_URL) : step.snippet(MCP_URL);
		expect(code.split(MCP_URL)).toHaveLength(2);
	}
});

test("a client name belongs to one host at most", () => {
	const clientNames = MCP_HOSTS.flatMap((host) => host.clientNames);

	expect(new Set(clientNames).size).toBe(clientNames.length);
	expect(clientNames.every((name) => name === name.toLowerCase())).toBe(true);
});
