import type { McpHost } from "./mcp-hosts";

/** Read-only, needs no model provider and costs nothing, so it works on a new install. */
export const CONNECTION_TEST_PROMPT =
	"Call the Ragson tool get_status and tell me if the connection works. Only read. Do not create, change or delete anything.";

const indented = (text: string) => text.replace(/^/gm, "   ");

function addInstruction({ setup }: McpHost, mcpUrl: string): string {
	if (setup.kind === "command")
		return `Check if you already have an MCP server named ragson. If its URL is ${mcpUrl}, go to step 2. If its URL is different, it is another Ragson: remove it with ${setup.removeCommand} and tell me its old URL. Then run this command:\n${indented(setup.command(mcpUrl))}`;
	return `Add this server to ${setup.filePath}. Keep the other servers. If ragson is already there with another URL, it is another Ragson: replace it and tell me its old URL:\n${indented(setup.snippet(mcpUrl))}`;
}

/** What the user pastes in the agent, so the agent adds Ragson to itself and tests it. */
export function installPromptOf(host: McpHost, mcpUrl: string): string {
	const checkInstruction = host.listCommand
		? `Run ${host.listCommand} and check that ragson is in the list with the URL ${mcpUrl}.`
		: `Check that ragson is in your list of MCP servers with the URL ${mcpUrl}.`;
	return `Install the Ragson MCP server for me, then test it.

1. ${addInstruction(host, mcpUrl)}
2. ${checkInstruction}
3. If you added or changed ragson now, or you cannot see its tools, stop here: this session does not use the new URL. Tell me how to reload my MCP servers and start a new session, and give me the text of step 4 to paste there.
4. ${CONNECTION_TEST_PROMPT}

If a step fails, show me the exact error and do not try another way.`;
}
