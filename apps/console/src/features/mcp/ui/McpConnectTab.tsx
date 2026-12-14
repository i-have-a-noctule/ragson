import { defaultHostIdOf, hostConnectionsOf } from "../model/host-connection";
import type { McpHostId } from "../model/mcp-hosts";
import type { McpStatus } from "../model/mcp-types";
import { CodeSnippet } from "./CodeSnippet";
import { McpHostDetail } from "./McpHostDetail";
import { McpHostList } from "./McpHostList";

interface McpConnectTabProps {
	status: McpStatus;
	selectedHostId: McpHostId | undefined;
	onSelectHost: (hostId: McpHostId) => void;
}

export function McpConnectTab({
	status,
	selectedHostId,
	onSelectHost,
}: McpConnectTabProps) {
	const connections = hostConnectionsOf(status);
	const hostId = selectedHostId ?? defaultHostIdOf(connections);
	const selected =
		connections.find((connection) => connection.host.id === hostId) ??
		connections[0];
	return (
		<div className="mcp-connect">
			<div className="mcp-server-url">
				<span className="mcp-server-url-label">Server URL</span>
				<CodeSnippet code={status.mcp_url} label="Server URL" />
			</div>
			{selected && (
				<div className="mcp-split">
					<McpHostList
						connections={connections}
						selected={selected.host.id}
						onSelect={onSelectHost}
					/>
					<McpHostDetail
						key={selected.host.id}
						connection={selected}
						mcpUrl={status.mcp_url}
						isServerRunning={status.server_state === "running"}
					/>
				</div>
			)}
		</div>
	);
}
