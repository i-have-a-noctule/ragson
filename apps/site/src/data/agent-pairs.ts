/*
 * The agent section pairs each MCP host with a model provider it can run on, so the connect
 * command on the left and the chat on the right change together. Its last host is the generic one:
 * any other MCP client. The host labels and their setup (a command or a config file) copy the
 * console's apps/console/src/features/mcp/model/mcp-hosts.ts. The port is the one of
 * docker-compose.yml.
 */
import type { LogoKey } from "./logos";

export const MCP_PORT = "8765";
export const MCP_URL = `http://localhost:${MCP_PORT}/mcp`;
const SERVER_NAME = "ragson";
const MCP_REMOTE_PACKAGE = "mcp-remote@0.19.1";

const json = (config: object) => JSON.stringify(config, null, 2);

export interface AgentPair {
	/** The model provider the host runs on. A host that runs on any provider names none. */
	provider?: { logo: LogoKey; name: string };
	host: { logo: LogoKey; label: string };
	/** A command runs in a terminal; a config goes in the file it names. */
	setup: { kind: "command"; code: string } | { kind: "config"; file: string; code: string };
}

export const AGENT_PAIRS: readonly AgentPair[] = [
	{
		provider: { logo: "claude", name: "Claude" },
		host: { logo: "claudeCode", label: "Claude Code" },
		setup: { kind: "command", code: `claude mcp add --scope user --transport http ${SERVER_NAME} ${MCP_URL}` },
	},
	{
		provider: { logo: "claude", name: "Claude" },
		host: { logo: "claudeDesktop", label: "Claude Desktop" },
		setup: {
			kind: "config",
			file: "~/Library/Application Support/Claude/claude_desktop_config.json",
			code: json({ mcpServers: { [SERVER_NAME]: { command: "npx", args: ["-y", MCP_REMOTE_PACKAGE, MCP_URL] } } }),
		},
	},
	{
		provider: { logo: "openai", name: "OpenAI" },
		host: { logo: "codex", label: "Codex CLI" },
		setup: { kind: "command", code: `codex mcp add ${SERVER_NAME} --url ${MCP_URL}` },
	},
	{
		provider: { logo: "gemini", name: "Gemini" },
		host: { logo: "geminiCli", label: "Gemini CLI" },
		setup: { kind: "command", code: `gemini mcp add --scope user --transport http ${SERVER_NAME} ${MCP_URL}` },
	},
	{
		provider: { logo: "xai", name: "Grok" },
		host: { logo: "cursor", label: "Cursor" },
		setup: { kind: "config", file: "~/.cursor/mcp.json", code: json({ mcpServers: { [SERVER_NAME]: { url: MCP_URL } } }) },
	},
	{
		host: { logo: "copilot", label: "GitHub Copilot CLI" },
		setup: { kind: "command", code: `copilot mcp add --transport http ${SERVER_NAME} ${MCP_URL}` },
	},
];

/** The generic host of the agent section: any other MCP client, which runs on any model provider. */
export const ANY_MCP_HOST: AgentPair = {
	host: { logo: "mcp", label: "Any MCP host" },
	setup: { kind: "config", file: "The MCP config file of your host", code: json({ mcpServers: { [SERVER_NAME]: { type: "http", url: MCP_URL } } }) },
};

/** Every host of the agent section, in the order of its tabs: the named hosts, then the generic one. */
export const MCP_HOSTS: readonly AgentPair[] = [...AGENT_PAIRS, ANY_MCP_HOST];

const escapeHtml = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** The setup of a host as terminal markup. */
export function setupHtml(pair: AgentPair): string {
	const code = escapeHtml(pair.setup.code);
	return pair.setup.kind === "command" ? `<span class="prompt">$ </span>${code}` : `<span class="out">// ${escapeHtml(pair.setup.file)}</span>\n${code}`;
}
