import {
	DEFAULT_HOST_ID,
	MCP_HOSTS,
	type McpHost,
	type McpHostId,
	OTHER_HOST_ID,
} from "./mcp-hosts";
import type { McpClientStatus, McpServerState, McpStatus } from "./mcp-types";

export type HostConnectionState = "active" | "seen" | "never";

export interface HostConnection {
	host: McpHost;
	state: HostConnectionState;
	clients: McpClientStatus[];
	lastCallAt: string | null;
}

export interface McpSummary {
	serverState: McpServerState;
	activeHosts: number;
	knownHosts: number;
}

export const HOST_CONNECTION_LABELS: Record<HostConnectionState, string> = {
	active: "Active",
	seen: "Seen",
	never: "Never",
};

// mcp-remote renames the client it relays to "claude-ai (via mcp-remote 0.1.37)".
const RELAY_SUFFIX = / \(via .*\)$/;

export function hostIdOfClient(clientName: string): McpHostId {
	const normalizedName = clientName.toLowerCase().replace(RELAY_SUFFIX, "");
	const matchedHost = MCP_HOSTS.find((host) =>
		host.clientNames.includes(normalizedName),
	);
	return matchedHost?.id ?? OTHER_HOST_ID;
}

export function hostConnectionsOf(
	status: McpStatus | undefined,
): HostConnection[] {
	const clients = status?.clients ?? [];
	return MCP_HOSTS.map((host) =>
		hostConnectionOf(
			host,
			clients.filter(
				(client) => hostIdOfClient(client.client_name) === host.id,
			),
		),
	);
}

function hostConnectionOf(
	host: McpHost,
	clients: McpClientStatus[],
): HostConnection {
	const lastCallAt = clients.reduce<string | null>(
		(latest, client) =>
			latest === null || Date.parse(client.last_seen_at) > Date.parse(latest)
				? client.last_seen_at
				: latest,
		null,
	);
	return { host, state: stateOf(clients), clients, lastCallAt };
}

function stateOf(clients: McpClientStatus[]): HostConnectionState {
	if (clients.some((client) => client.activity === "active")) return "active";
	return clients.length > 0 ? "seen" : "never";
}

export function defaultHostIdOf(connections: HostConnection[]): McpHostId {
	const activeConnection = connections.find(
		(connection) => connection.state === "active",
	);
	return activeConnection?.host.id ?? DEFAULT_HOST_ID;
}

export function mcpSummaryOf(status: McpStatus): McpSummary {
	const connections = hostConnectionsOf(status);
	return {
		serverState: status.server_state,
		activeHosts: connections.filter(({ state }) => state === "active").length,
		knownHosts: connections.filter(({ state }) => state !== "never").length,
	};
}

/**
 * The agent that ended the wait of the onboarding: the chosen one, else any agent that called,
 * because a host can report a client name that the console does not know.
 */
export function connectedHostOf(
	connections: HostConnection[],
	chosenHostId: McpHostId | undefined,
): HostConnection | undefined {
	const called = connections.filter(
		(connection) => connection.lastCallAt !== null,
	);
	return (
		called.find((connection) => connection.host.id === chosenHostId) ??
		called[0]
	);
}
