import { Activity, Bot, History, Wrench } from "lucide-react";
import { formatInt } from "@/shared/lib/format";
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
				icon={Activity}
				label="Server"
				value={SERVER_STATE_LABELS[status.server_state]}
				note={isRunning ? status.server_version : undefined}
				tone={isRunning ? undefined : "alert"}
			/>
			<StatTile
				icon={Bot}
				label="Active hosts"
				value={formatInt(summary.activeHosts)}
				note={`Last ${status.active_window_minutes} min`}
			/>
			<StatTile
				icon={History}
				label="Known hosts"
				value={formatInt(summary.knownHosts)}
			/>
			{isRunning && (
				<StatTile
					icon={Wrench}
					label="Tools"
					value={formatInt(status.tools.length)}
				/>
			)}
		</StatTiles>
	);
}
