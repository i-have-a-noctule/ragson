import { expect, test } from "vitest";
import { CONNECTION_TEST_PROMPT, installPromptOf } from "./agent-install";
import { MCP_HOSTS } from "./mcp-hosts";

const MCP_URL = "http://localhost:8765/mcp";

const promptOf = (hostId: string) => {
	const host = MCP_HOSTS.find((candidate) => candidate.id === hostId);
	if (!host) throw new Error(`No host ${hostId}`);
	return installPromptOf(host, MCP_URL);
};

test("a terminal agent gets its own add and list commands", () => {
	const prompt = promptOf("copilot");

	expect(prompt).toContain(
		`copilot mcp add --transport http ragson ${MCP_URL}`,
	);
	expect(prompt).toContain("Run copilot mcp list");
});

test("an agent with a config file gets the file and the entry to add", () => {
	const prompt = promptOf("cursor");

	expect(prompt).toContain("Add this server to ~/.cursor/mcp.json");
	expect(prompt).toContain(`"url": "${MCP_URL}"`);
});

test("an agent never keeps a ragson entry that belongs to another Ragson", () => {
	expect(promptOf("claude-code")).toContain("claude mcp remove ragson");
	expect(promptOf("cursor")).toContain("replace it");
	for (const host of MCP_HOSTS)
		expect(installPromptOf(host, MCP_URL)).toContain(`with the URL ${MCP_URL}`);
});

test("every prompt asks for a new session and holds the read-only test", () => {
	for (const host of MCP_HOSTS) {
		const prompt = installPromptOf(host, MCP_URL);
		expect(prompt).toContain("start a new session");
		expect(prompt).toContain(CONNECTION_TEST_PROMPT);
	}
});
