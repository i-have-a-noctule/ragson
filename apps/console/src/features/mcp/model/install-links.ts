export const MCP_SERVER_NAME = "ragson";
const CURSOR_INSTALL_URL = "cursor://anysphere.cursor-deeplink/mcp/install";
const VSCODE_INSTALL_URL = "vscode:mcp/install";

export const cursorInstallLink = (mcpUrl: string) =>
	`${CURSOR_INSTALL_URL}?name=${MCP_SERVER_NAME}&config=${encodeURIComponent(btoa(JSON.stringify({ url: mcpUrl })))}`;

export const vscodeInstallLink = (mcpUrl: string) =>
	`${VSCODE_INSTALL_URL}?${encodeURIComponent(JSON.stringify({ name: MCP_SERVER_NAME, type: "http", url: mcpUrl }))}`;
