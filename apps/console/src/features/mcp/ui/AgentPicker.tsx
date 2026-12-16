import type { ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon } from "@/shared/ui/icons";
import { MCP_HOSTS, type McpHost, type McpHostId } from "../model/mcp-hosts";
import { HostMark } from "./HostMark";

interface AgentPickerProps {
	selected: McpHost;
	onSelect: (hostId: McpHostId) => void;
	onContinue: () => void;
	skipAction: ReactNode;
}

function setupEffortOf(host: McpHost): string {
	if (host.installLink) return "One click";
	return host.setup.kind === "command" ? "One command" : "Config file";
}

export function AgentPicker({
	selected,
	onSelect,
	onContinue,
	skipAction,
}: AgentPickerProps) {
	return (
		<>
			<fieldset className="mcp-host-options connect-agent-hosts connect-agent-body scroll-visible">
				<legend className="sr-only">Agent to connect</legend>
				{MCP_HOSTS.map((host) => (
					<label key={host.id} className="mcp-host-option">
						<input
							type="radio"
							name="connect-agent-host"
							value={host.id}
							checked={host.id === selected.id}
							onChange={() => onSelect(host.id)}
						/>
						<HostMark host={host} />
						<span className="mcp-host-option-name">{host.label}</span>
						<span className="mcp-host-option-state">{setupEffortOf(host)}</span>
					</label>
				))}
			</fieldset>
			<div className="connect-agent-actions">
				<Button type="button" variant="primary" onClick={onContinue}>
					Continue with {selected.label}
					<ArrowRightIcon size={16} aria-hidden="true" />
				</Button>
				{skipAction}
			</div>
		</>
	);
}
