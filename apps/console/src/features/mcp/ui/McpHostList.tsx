import { useNow } from "@/shared/hooks/useNow";
import type { IconComponent } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import {
	HOST_CONNECTION_LABELS,
	type HostConnection,
} from "../model/host-connection";
import type { McpHostId } from "../model/mcp-hosts";
import { formatTimeAgo } from "../model/time-ago";
import { HostMark } from "./HostMark";

const CLOCK_TICK_MS = 30_000;

interface McpHostListProps {
	icon: IconComponent;
	title: string;
	/** The search param that holds the selection, so it also names the group and its heading. */
	name: "agent" | "host";
	connections: HostConnection[];
	selected: McpHostId;
	onSelect: (hostId: McpHostId) => void;
}

export function McpHostList({
	icon,
	title,
	name,
	connections,
	selected,
	onSelect,
}: McpHostListProps) {
	const now = useNow(true, CLOCK_TICK_MS);
	return (
		<Section
			icon={icon}
			title={title}
			titleId={`mcp-${name}-list-title`}
			className="mcp-host-list"
		>
			<fieldset className="mcp-host-options">
				<legend className="sr-only">{title}</legend>
				{connections.map(({ host, state, lastCallAt }) => (
					<label key={host.id} className="mcp-host-option">
						<input
							type="radio"
							name={`mcp-${name}`}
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
						<span className="mcp-host-option-name">
							{host.label}
							{lastCallAt !== null && (
								<span className="mcp-host-option-call">
									Last call {formatTimeAgo(lastCallAt, now)}
								</span>
							)}
						</span>
						{lastCallAt !== null && (
							<span className="mcp-host-option-state">
								{HOST_CONNECTION_LABELS[state]}
							</span>
						)}
					</label>
				))}
			</fieldset>
		</Section>
	);
}
