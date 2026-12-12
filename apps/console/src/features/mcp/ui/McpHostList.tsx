import { ListIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import {
	HOST_CONNECTION_LABELS,
	type HostConnection,
} from "../model/host-connection";
import type { McpHostId } from "../model/mcp-hosts";
import { HostMark } from "./HostMark";

interface McpHostListProps {
	connections: HostConnection[];
	selected: McpHostId;
	onSelect: (hostId: McpHostId) => void;
}

export function McpHostList({
	connections,
	selected,
	onSelect,
}: McpHostListProps) {
	return (
		<Section
			icon={ListIcon}
			title="Hosts"
			titleId="mcp-host-list-title"
			className="mcp-host-list"
		>
			<fieldset className="mcp-host-options">
				<legend className="sr-only">Host to connect</legend>
				{connections.map(({ host, state }) => (
					<label key={host.id} className="mcp-host-option">
						<input
							type="radio"
							name="mcp-host"
							value={host.id}
							checked={host.id === selected}
							onChange={() => onSelect(host.id)}
						/>
						<span
							className="signal-led"
							data-level={state === "active" ? "ok" : "idle"}
							aria-hidden="true"
						/>
						<HostMark host={host} />
						<span className="mcp-host-option-name">{host.label}</span>
						<span className="mcp-host-option-state">
							{HOST_CONNECTION_LABELS[state]}
						</span>
					</label>
				))}
			</fieldset>
		</Section>
	);
}
