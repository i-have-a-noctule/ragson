/*
 * The agent section pairs each MCP host with a model provider it can run on, so the connect
 * command on the left and the chat on the right change together. The host labels and their setup
 * (a command or a config file) copy the console's apps/web-frontend-ui/src/features/mcp/model/
 * mcp-hosts.ts; the port is a placeholder because the reader's MCP server may use any port.
 */
import type { LogoKey } from "./logos";

export const MCP_PORT = "<PORT>";
export const MCP_URL = `http://localhost:${MCP_PORT}/mcp`;
const SERVER_NAME = "ragson";

const json = (config: object) => JSON.stringify(config, null, 2);

export interface AgentPair {
	provider: { logo: LogoKey; name: string };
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
		host: { logo: "cursor", label: "Grok Build (Cursor)" },
		setup: { kind: "config", file: "~/.cursor/mcp.json", code: json({ mcpServers: { [SERVER_NAME]: { url: MCP_URL } } }) },
	},
	{
		provider: { logo: "deepseek", name: "DeepSeek" },
		host: { logo: "vscode", label: "VS Code" },
		setup: { kind: "command", code: `code --add-mcp '${JSON.stringify({ name: SERVER_NAME, type: "http", url: MCP_URL })}'` },
	},
	{
		provider: { logo: "qwen", name: "Qwen" },
		host: { logo: "zed", label: "Zed" },
		setup: { kind: "config", file: "~/.config/zed/settings.json", code: json({ context_servers: { [SERVER_NAME]: { url: MCP_URL } } }) },
	},
	{
		provider: { logo: "zai", name: "GLM" },
		host: { logo: "windsurf", label: "Devin Desktop (Windsurf)" },
		setup: { kind: "command", code: `devin mcp add ${SERVER_NAME} --url ${MCP_URL}` },
	},
];

const escapeHtml = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** The setup of a host as terminal markup, with the port placeholder marked. */
export function setupHtml(pair: AgentPair): string {
	const code = escapeHtml(pair.setup.code).replaceAll(escapeHtml(MCP_PORT), `<span class="placeholder">${escapeHtml(MCP_PORT)}</span>`);
	return pair.setup.kind === "command" ? `<span class="prompt">$ </span>${code}` : `<span class="out">// ${escapeHtml(pair.setup.file)}</span>\n${code}`;
}
