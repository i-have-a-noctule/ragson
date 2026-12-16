import { expect, test } from "vitest";
import { cursorInstallLink } from "./install-links";

const MCP_URL = "http://localhost:8765/mcp";

test("the Cursor link carries the server URL as base64 JSON", () => {
	const link = new URL(cursorInstallLink(MCP_URL));
	const config = link.searchParams.get("config") ?? "";

	expect(link.searchParams.get("name")).toBe("ragson");
	expect(JSON.parse(atob(config))).toEqual({ url: MCP_URL });
});
