import type { ReactNode } from "react";
import {
	type Capability,
	MAIN_CAPABILITIES,
	MORE_CAPABILITIES,
} from "../model/example-prompts";
import type { McpToolStatus } from "../model/mcp-types";
import { CapabilityScene } from "./CapabilityScene";
import { CapabilityTile, type ToolsByName } from "./CapabilityTile";

function CapabilityEntry({
	capability,
	toolsByName,
}: {
	capability: Capability;
	toolsByName: ToolsByName;
}) {
	return (
		<CapabilityTile
			title={capability.title}
			detail={capability.detail}
			before={{
				picture: <CapabilityScene id={capability.id} side="before" />,
				caption: capability.before,
			}}
			after={{
				picture: <CapabilityScene id={capability.id} side="after" />,
				caption: capability.after,
			}}
			prompt={capability.text}
			tools={capability.tools}
			toolsByName={toolsByName}
		/>
	);
}

/** What an agent can do, in pictures: the main actions first, then the rest in a smaller size. */
export function McpCapabilitiesTab({
	tools,
	renderStoreCapability,
}: {
	tools: McpToolStatus[];
	/** The tile that moves to another vector store, which only Storage knows. */
	renderStoreCapability: (toolsByName: ToolsByName) => ReactNode;
}) {
	const toolsByName = new Map(tools.map((tool) => [tool.name, tool]));
	return (
		<div className="capabilities">
			<p className="hint">
				Copy a prompt and paste it in your coding agent. The agent does the work
				and asks you before each choice.
			</p>
			<ul className="capability-grid" aria-label="Main actions">
				{MAIN_CAPABILITIES.map((capability) => (
					<CapabilityEntry
						key={capability.id}
						capability={capability}
						toolsByName={toolsByName}
					/>
				))}
				{renderStoreCapability(toolsByName)}
			</ul>
			<ul
				className="capability-grid"
				data-size="small"
				aria-label="More actions"
			>
				{MORE_CAPABILITIES.map((capability) => (
					<CapabilityEntry
						key={capability.id}
						capability={capability}
						toolsByName={toolsByName}
					/>
				))}
			</ul>
		</div>
	);
}
