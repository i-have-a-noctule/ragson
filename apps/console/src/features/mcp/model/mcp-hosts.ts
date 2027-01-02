import type { BrandLogoAsset } from "@/shared/ui/BrandLogo";
import { cursorInstallLink, MCP_SERVER_NAME } from "./install-links";
import { MCP_REMOTE_PACKAGE } from "./mcp-remote";

export const MCP_HOST_IDS = [
	"claude-code",
	"claude-desktop",
	"codex",
	"gemini-cli",
	"cursor",
	"copilot",
	"other",
] as const;

export type McpHostId = (typeof MCP_HOST_IDS)[number];

export type McpSetupStep =
	| {
			kind: "command";
			title: string;
			command: (mcpUrl: string) => string;
			/** An existing entry can belong to another Ragson, and some hosts refuse to replace it. */
			removeCommand: string;
	  }
	| {
			kind: "config";
			title: string;
			filePath: string;
			snippet: (mcpUrl: string) => string;
	  };

/** How a host loads a server that was just added. */
export interface McpReload {
	title: string;
	text: string;
}

export interface McpHost {
	id: McpHostId;
	label: string;
	logo: BrandLogoAsset | null;
	clientNames: readonly string[];
	setup: McpSetupStep;
	reload: McpReload;
	listCommand?: string;
	/** False for a host that cannot change its own MCP config. */
	installsFromPrompt: boolean;
	installLink?: (mcpUrl: string) => string;
	installLabel?: string;
	docsUrl: string;
}

export const OTHER_HOST_ID: McpHostId = "other";
export const DEFAULT_HOST_ID: McpHostId = "claude-code";

const mono = (name: string): BrandLogoAsset => ({
	file: `${name}.svg`,
	tone: "mono",
});

const jsonOf = (config: object) => JSON.stringify(config, null, 2);

const mcpServersConfig = (server: object) =>
	jsonOf({ mcpServers: { [MCP_SERVER_NAME]: server } });

const newSession = (command: string, expected: string): McpReload => ({
	title: "Start a new session",
	text: `An open session does not see the new server. Close it and run ${command} again. Then type /mcp: ragson must ${expected}.`,
});

export const MCP_HOSTS: readonly McpHost[] = [
	{
		id: "claude-code",
		label: "Claude Code",
		logo: mono("claude-code"),
		clientNames: ["claude-code"],
		setup: {
			kind: "command",
			title: "Add Ragson",
			command: (mcpUrl) =>
				`claude mcp add --scope user --transport http ${MCP_SERVER_NAME} ${mcpUrl}`,
			removeCommand: `claude mcp remove ${MCP_SERVER_NAME}`,
		},
		reload: newSession("claude", "show as connected"),
		listCommand: "claude mcp list",
		installsFromPrompt: true,
		docsUrl: "https://code.claude.com/docs/en/mcp",
	},
	{
		id: "claude-desktop",
		label: "Claude Desktop",
		logo: mono("claude"),
		clientNames: ["claude-ai"],
		setup: {
			kind: "config",
			title: "Add Ragson to the config (npx needs Node.js)",
			filePath:
				"~/Library/Application Support/Claude/claude_desktop_config.json",
			snippet: (mcpUrl) =>
				mcpServersConfig({
					command: "npx",
					args: ["-y", MCP_REMOTE_PACKAGE, mcpUrl],
				}),
		},
		reload: {
			title: "Restart Claude Desktop",
			text: "Quit the app fully and open it again. It reads the config only when it starts.",
		},
		installsFromPrompt: false,
		docsUrl:
			"https://modelcontextprotocol.io/docs/develop/connect-remote-servers",
	},
	{
		id: "codex",
		label: "Codex CLI",
		logo: mono("openai"),
		clientNames: ["codex-mcp-client"],
		setup: {
			kind: "command",
			title: "Add Ragson",
			command: (mcpUrl) => `codex mcp add ${MCP_SERVER_NAME} --url ${mcpUrl}`,
			removeCommand: `codex mcp remove ${MCP_SERVER_NAME}`,
		},
		reload: newSession("codex", "be in the list"),
		listCommand: "codex mcp list",
		installsFromPrompt: true,
		docsUrl: "https://developers.openai.com/codex/mcp",
	},
	{
		id: "gemini-cli",
		label: "Gemini CLI",
		logo: mono("gemini"),
		clientNames: ["gemini-cli-mcp-client"],
		setup: {
			kind: "command",
			title: "Add Ragson",
			command: (mcpUrl) =>
				`gemini mcp add --scope user --transport http ${MCP_SERVER_NAME} ${mcpUrl}`,
			removeCommand: `gemini mcp remove --scope user ${MCP_SERVER_NAME}`,
		},
		reload: newSession("gemini", "be in the list"),
		listCommand: "gemini mcp list",
		installsFromPrompt: true,
		docsUrl: "https://geminicli.com/docs/tools/mcp-server/",
	},
	{
		id: "cursor",
		label: "Grok Build (Cursor)",
		logo: mono("cursor"),
		clientNames: ["cursor-vscode"],
		setup: {
			kind: "config",
			title: "Or add Ragson to the config",
			filePath: "~/.cursor/mcp.json",
			snippet: (mcpUrl) => mcpServersConfig({ url: mcpUrl }),
		},
		installLink: cursorInstallLink,
		installLabel: "Add to Grok Build",
		reload: {
			title: "Reload the MCP servers",
			text: "Open the MCP settings and check that ragson is on. Then start a new chat.",
		},
		installsFromPrompt: true,
		docsUrl: "https://docs.grok.com/build/agents-window/mcp",
	},
	{
		id: "copilot",
		label: "GitHub Copilot CLI",
		logo: mono("github-copilot"),
		// The docs do not name the client; both names come from public reports.
		clientNames: ["github-copilot-cli", "github-copilot-developer"],
		setup: {
			kind: "command",
			title: "Add Ragson",
			command: (mcpUrl) =>
				`copilot mcp add --transport http ${MCP_SERVER_NAME} ${mcpUrl}`,
			removeCommand: `copilot mcp remove ${MCP_SERVER_NAME}`,
		},
		reload: newSession("copilot", "be in the list"),
		listCommand: "copilot mcp list",
		installsFromPrompt: true,
		docsUrl:
			"https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers",
	},
	{
		id: "other",
		label: "Other MCP host",
		logo: null,
		clientNames: [],
		setup: {
			kind: "config",
			title: "Add Ragson to the MCP config of the host",
			filePath: "The MCP config file of your host",
			snippet: (mcpUrl) => mcpServersConfig({ type: "http", url: mcpUrl }),
		},
		reload: {
			title: "Reload the MCP servers",
			text: "Reload the MCP servers of your host, or restart it. Then start a new session.",
		},
		installsFromPrompt: true,
		docsUrl: "https://modelcontextprotocol.io/clients",
	},
];
