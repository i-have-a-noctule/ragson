import { CodeSnippet } from "@/shared/ui/CodeSnippet";
import { CableIcon, ListIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import {
	connectedHostsOf,
	type HostConnection,
	hostConnectionsOf,
	isConnected,
} from "../model/host-connection";
import type { McpHostId } from "../model/mcp-hosts";
import type { McpSearch } from "../model/mcp-search";
import type { McpStatus } from "../model/mcp-types";
import { McpHostDetail } from "./McpHostDetail";
import { McpHostList } from "./McpHostList";

const selectedOf = (
	connections: HostConnection[],
	hostId: McpHostId | undefined,
) => connections.find(({ host }) => host.id === hostId) ?? connections[0];

interface McpConnectTabProps {
	status: McpStatus;
	search: McpSearch;
	onSearchChange: (search: McpSearch) => void;
}

/** The connected agents first, then the server URL and the agents that can still connect. */
export function McpConnectTab({
	status,
	search,
	onSearchChange,
}: McpConnectTabProps) {
	const connections = hostConnectionsOf(status);
	const connectedHosts = connectedHostsOf(connections);
	const otherHosts = connections.filter(
		(connection) => !isConnected(connection),
	);
	const shownAgent = selectedOf(connectedHosts, search.agent);
	const hostToConnect = selectedOf(otherHosts, search.host);
	const isServerRunning = status.server_state === "running";
	return (
		<div className="mcp-connect">
			{shownAgent ? (
				<div className="mcp-split">
					<McpHostList
						icon={CableIcon}
						title="Connected agents"
						name="agent"
						connections={connectedHosts}
						selected={shownAgent.host.id}
						onSelect={(agent) => onSearchChange({ ...search, agent })}
					/>
					<McpHostDetail
						key={shownAgent.host.id}
						connection={shownAgent}
						mcpUrl={status.mcp_url}
						isServerRunning={isServerRunning}
					/>
				</div>
			) : (
				<Section
					icon={CableIcon}
					title="Connected agents"
					titleId="mcp-agent-list-title"
				>
					<p className="mcp-step-text">
						No agent has called yet. Choose one below and follow its steps. It
						shows here after its first call.
					</p>
				</Section>
			)}
			<div className="mcp-server-url">
				<span className="mcp-server-url-label">Server URL</span>
				<CodeSnippet code={status.mcp_url} label="Server URL" />
			</div>
			{hostToConnect && (
				<div className="mcp-split">
					<McpHostList
						icon={ListIcon}
						title={shownAgent ? "Connect another agent" : "Connect an agent"}
						name="host"
						connections={otherHosts}
						selected={hostToConnect.host.id}
						onSelect={(host) => onSearchChange({ ...search, host })}
					/>
					<McpHostDetail
						key={hostToConnect.host.id}
						connection={hostToConnect}
						mcpUrl={status.mcp_url}
						isServerRunning={isServerRunning}
					/>
				</div>
			)}
		</div>
	);
}
