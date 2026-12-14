import { formatInt } from "@/shared/lib/format";
import {
	ActivityIcon,
	AgentIcon,
	HistoryIcon,
	WrenchIcon,
} from "@/shared/ui/icons";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { mcpSummaryOf } from "../model/host-connection";
import { SERVER_STATE_LABELS } from "../model/mcp-server-state";
import type { McpStatus } from "../model/mcp-types";

export function McpStatTiles({ status }: { status: McpStatus }) {
	const summary = mcpSummaryOf(status);
	const isRunning = status.server_state === "running";
	return (
		<StatTiles label="MCP totals">
			<StatTile
				icon={ActivityIcon}
				label="Server"
				value={SERVER_STATE_LABELS[status.server_state]}
				note={isRunning ? status.server_version : undefined}
				tone={isRunning ? undefined : "alert"}
			/>
			<StatTile
				icon={AgentIcon}
				label="Active hosts"
				value={formatInt(summary.activeHosts)}
				note={`Last ${status.active_window_minutes} min`}
			/>
			<StatTile
				icon={HistoryIcon}
				label="Known hosts"
				value={formatInt(summary.knownHosts)}
			/>
			{isRunning && (
				<StatTile
					icon={WrenchIcon}
					label="Tools"
					value={formatInt(status.tools.length)}
				/>
			)}
		</StatTiles>
	);
}
