import { expect, test } from "vitest";
import {
	connectedHostOf,
	defaultHostIdOf,
	hostConnectionsOf,
	hostIdOfClient,
	mcpSummaryOf,
} from "./host-connection";
import type { McpClientStatus, McpStatus } from "./mcp-types";

const client = (
	clientName: string,
	activity: McpClientStatus["activity"],
	lastSeenAt = "2026-12-10T12:00:00Z",
): McpClientStatus => ({
	client_name: clientName,
	client_version: "1.0",
	first_seen_at: "2026-12-01T12:00:00Z",
	last_seen_at: lastSeenAt,
	activity,
});

const statusWith = (...clients: McpClientStatus[]): McpStatus => ({
	server_state: "running",
	mcp_url: "http://localhost:8765/mcp",
	server_version: "0.1.0",
	started_at: "2026-12-10T09:00:00Z",
	tools: [],
	clients,
	agent_step: "pending",
	active_window_minutes: 15,
	checked_at: "2026-12-10T12:01:00Z",
});

test("matches a client name to its host without regard to case", () => {
	expect(hostIdOfClient("claude-code")).toBe("claude-code");
	expect(hostIdOfClient("Codex-MCP-Client")).toBe("codex");
	expect(hostIdOfClient("github-copilot-cli")).toBe("copilot");
	expect(hostIdOfClient("claude-ai (via mcp-remote 0.1.37)")).toBe(
		"claude-desktop",
	);
	expect(hostIdOfClient("my-agent")).toBe("other");
});

test("gives every host one state and keeps an unknown client under Other", () => {
	const connections = hostConnectionsOf(
		statusWith(
			client("claude-code", "active"),
			client("cursor-vscode", "seen", "2026-12-08T12:00:00Z"),
			client("my-agent", "seen", "2026-12-07T12:00:00Z"),
		),
	);
	const stateOf = (hostId: string) =>
		connections.find((connection) => connection.host.id === hostId);

	expect(stateOf("claude-code")?.state).toBe("active");
	expect(stateOf("cursor")?.state).toBe("seen");
	expect(stateOf("cursor")?.lastCallAt).toBe("2026-12-08T12:00:00Z");
	expect(stateOf("codex")?.state).toBe("never");
	expect(
		stateOf("other")?.clients.map(({ client_name }) => client_name),
	).toEqual(["my-agent"]);
});

test("opens on the first active host, else on Claude Code", () => {
	expect(
		defaultHostIdOf(
			hostConnectionsOf(statusWith(client("codex-mcp-client", "active"))),
		),
	).toBe("codex");
	expect(defaultHostIdOf(hostConnectionsOf(statusWith()))).toBe("claude-code");
});

test("counts the hosts that called recently and the hosts that ever called", () => {
	expect(
		mcpSummaryOf(
			statusWith(
				client("claude-code", "active"),
				client("codex-mcp-client", "seen"),
			),
		),
	).toEqual({ serverState: "running", activeHosts: 1, knownHosts: 2 });
});

test("the first call of any agent ends the wait, the chosen agent first", () => {
	const unknownAgent = client("my-agent", "active");

	expect(
		connectedHostOf(hostConnectionsOf(statusWith()), "codex"),
	).toBeUndefined();
	expect(
		connectedHostOf(hostConnectionsOf(statusWith(unknownAgent)), "copilot")
			?.host.id,
	).toBe("other");
	expect(
		connectedHostOf(
			hostConnectionsOf(
				statusWith(unknownAgent, client("codex-mcp-client", "seen")),
			),
			"codex",
		)?.host.id,
	).toBe("codex");
});
