import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { Section } from "@/shared/ui/Section";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/shared/ui/tooltip";
import { CAPABILITY_GROUPS } from "../model/example-prompts";
import type { McpToolStatus } from "../model/mcp-types";
import { TOOL_EFFECT_LABELS } from "../model/tool-list";

const TOOLTIP_DELAY_MS = 300;
const MISSING_TOOL_TEXT = "Not on this MCP server";

function ToolChip({
	name,
	tool,
}: {
	name: string;
	tool: McpToolStatus | undefined;
}) {
	return (
		<Tooltip>
			<TooltipTrigger className="tag mc-mono capability-tool">
				{name}
			</TooltipTrigger>
			<TooltipContent className="capability-tool-tip">
				{tool ? (
					<>
						<span>{tool.description}</span>
						<span className="capability-tool-effect">
							{TOOL_EFFECT_LABELS[tool.effect]}
						</span>
					</>
				) : (
					MISSING_TOOL_TEXT
				)}
			</TooltipContent>
		</Tooltip>
	);
}

/** What an agent can do, area by area: prompts to copy, each with the tools it uses. */
export function McpCapabilitiesTab({ tools }: { tools: McpToolStatus[] }) {
	const toolsByName = new Map(tools.map((tool) => [tool.name, tool]));
	return (
		<TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
			<div className="mcp-capabilities">
				{CAPABILITY_GROUPS.map((group) => (
					<Section
						key={group.id}
						icon={group.icon}
						title={group.title}
						titleId={`mcp-capability-${group.id}`}
					>
						<p className="hint">{group.summary}</p>
						<ul className="mcp-prompts">
							{group.prompts.map((prompt) => (
								<li key={prompt.text} className="mcp-prompt">
									<p className="mcp-prompt-text">{prompt.text}</p>
									<span className="mcp-prompt-tools">
										{prompt.tools.map((name) => (
											<ToolChip
												key={name}
												name={name}
												tool={toolsByName.get(name)}
											/>
										))}
									</span>
									<CopyPromptButton prompt={prompt.text} />
								</li>
							))}
						</ul>
					</Section>
				))}
			</div>
		</TooltipProvider>
	);
}
