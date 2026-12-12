import type { BrandLogoAsset } from "@/shared/ui/BrandLogo";
import {
	cursorInstallLink,
	MCP_SERVER_NAME,
	vscodeInstallLink,
} from "./install-links";

export const MCP_HOST_IDS = [
	"claude-code",
	"claude-desktop",
	"cursor",
	"vscode",
	"windsurf",
	"codex",
	"gemini-cli",
	"zed",
	"other",
] as const;

export type McpHostId = (typeof MCP_HOST_IDS)[number];

export type McpSetupStep =
	| { kind: "command"; title: string; command: (mcpUrl: string) => string }
	| {
			kind: "config";
			title: string;
			filePath: string;
			snippet: (mcpUrl: string) => string;
	  };

export interface McpHost {
	id: McpHostId;
	label: string;
	logo: BrandLogoAsset | null;
	clientNames: readonly string[];
	setup: readonly McpSetupStep[];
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

export const MCP_HOSTS: readonly McpHost[] = [
	{
		id: "claude-code",
		label: "Claude Code",
		logo: mono("anthropic"),
		clientNames: ["claude-code"],
		setup: [
			{
				kind: "command",
				title: "Add Ragson",
				command: (mcpUrl) =>
					`claude mcp add --scope user --transport http ${MCP_SERVER_NAME} ${mcpUrl}`,
			},
		],
		docsUrl: "https://code.claude.com/docs/en/mcp",
	},
	{
		id: "claude-desktop",
		label: "Claude Desktop",
		logo: mono("anthropic"),
		clientNames: ["claude-ai"],
		setup: [
			{
				kind: "config",
				title: "Add Ragson to the config (npx needs Node.js)",
				filePath:
					"~/Library/Application Support/Claude/claude_desktop_config.json",
				snippet: (mcpUrl) =>
					mcpServersConfig({
						command: "npx",
						args: ["-y", "mcp-remote", mcpUrl],
					}),
			},
		],
		docsUrl:
			"https://modelcontextprotocol.io/docs/develop/connect-remote-servers",
	},
	{
		id: "cursor",
		label: "Grok Build (Cursor)",
		logo: mono("cursor"),
		clientNames: ["cursor-vscode"],
		setup: [
			{
				kind: "config",
				title: "Or add Ragson to the config",
				filePath: "~/.cursor/mcp.json",
				snippet: (mcpUrl) => mcpServersConfig({ url: mcpUrl }),
			},
		],
		installLink: cursorInstallLink,
		installLabel: "Add to Grok Build",
		docsUrl: "https://docs.grok.com/build/agents-window/mcp",
	},
	{
		id: "vscode",
		label: "VS Code",
		logo: mono("vscode"),
		clientNames: ["visual studio code", "visual studio code - insiders"],
		setup: [
			{
				kind: "command",
				title: "Or add Ragson from a terminal",
				command: (mcpUrl) =>
					`code --add-mcp '${JSON.stringify({ name: MCP_SERVER_NAME, type: "http", url: mcpUrl })}'`,
			},
		],
		installLink: vscodeInstallLink,
		installLabel: "Add to VS Code",
		docsUrl:
			"https://code.visualstudio.com/docs/agents/reference/mcp-configuration",
	},
	{
		id: "windsurf",
		label: "Devin Desktop (Windsurf)",
		logo: mono("windsurf"),
		clientNames: ["windsurf-client", "windsurf"],
		setup: [
			{
				kind: "command",
				title: "Add Ragson",
				command: (mcpUrl) => `devin mcp add ${MCP_SERVER_NAME} --url ${mcpUrl}`,
			},
			{
				kind: "config",
				title: "Or add Ragson to the config",
				filePath: "~/.config/devin/mcp_config.json",
				snippet: (mcpUrl) =>
					mcpServersConfig({ url: mcpUrl, transport: "http" }),
			},
		],
		docsUrl: "https://docs.devin.ai/cli/extensibility/mcp/configuration",
	},
	{
		id: "codex",
		label: "Codex CLI",
		logo: mono("openai"),
		clientNames: ["codex-mcp-client"],
		setup: [
			{
				kind: "command",
				title: "Add Ragson",
				command: (mcpUrl) => `codex mcp add ${MCP_SERVER_NAME} --url ${mcpUrl}`,
			},
		],
		docsUrl: "https://developers.openai.com/codex/mcp",
	},
	{
		id: "gemini-cli",
		label: "Gemini CLI",
		logo: mono("gemini"),
		clientNames: ["gemini-cli-mcp-client"],
		setup: [
			{
				kind: "command",
				title: "Add Ragson",
				command: (mcpUrl) =>
					`gemini mcp add --scope user --transport http ${MCP_SERVER_NAME} ${mcpUrl}`,
			},
		],
		docsUrl: "https://geminicli.com/docs/tools/mcp-server/",
	},
	{
		id: "zed",
		label: "Zed",
		logo: mono("zed"),
		clientNames: ["zed"],
		setup: [
			{
				kind: "config",
				title: "Add Ragson to the settings",
				filePath: "~/.config/zed/settings.json",
				snippet: (mcpUrl) =>
					jsonOf({ context_servers: { [MCP_SERVER_NAME]: { url: mcpUrl } } }),
			},
		],
		docsUrl: "https://zed.dev/docs/ai/mcp",
	},
	{
		id: "other",
		label: "Other MCP host",
		logo: null,
		clientNames: [],
		setup: [
			{
				kind: "config",
				title: "Add Ragson to the MCP config of the host",
				filePath: "The MCP config file of your host",
				snippet: (mcpUrl) => mcpServersConfig({ type: "http", url: mcpUrl }),
			},
		],
		docsUrl: "https://modelcontextprotocol.io/clients",
	},
];
