import type { ReactNode } from "react";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { IconButton } from "@/shared/ui/IconButton";
import { ArrowRightIcon, InfoIcon } from "@/shared/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import type { McpToolStatus } from "../model/mcp-types";
import { TOOL_EFFECT_LABELS } from "../model/tool-list";

const MISSING_TOOL_TEXT = "Not on this MCP server";

export type ToolsByName = ReadonlyMap<string, McpToolStatus>;

export interface CapabilityTileProps {
	title: string;
	detail: ReactNode;
	before: { picture: ReactNode; caption: ReactNode };
	after: { picture: ReactNode; caption: ReactNode };
	prompt: string;
	tools: readonly string[];
	toolsByName: ToolsByName;
	/** Takes the place of Copy prompt while the prompt can not work yet. */
	action?: ReactNode;
}

/** The prompt before it is copied, and the tools it lets the agent use. */
function PromptDetails({
	title,
	prompt,
	tools,
	toolsByName,
}: Pick<CapabilityTileProps, "title" | "prompt" | "tools" | "toolsByName">) {
	return (
		<Popover>
			<PopoverTrigger asChild>
				<IconButton icon={InfoIcon} label={`See the prompt: ${title}`} />
			</PopoverTrigger>
			<PopoverContent className="capability-details" align="start">
				<p>{prompt}</p>
				<dl>
					{tools.map((name) => {
						const tool = toolsByName.get(name);
						return (
							<div key={name}>
								<dt className="mc-mono">{name}</dt>
								<dd>
									{tool ? TOOL_EFFECT_LABELS[tool.effect] : MISSING_TOOL_TEXT}
								</dd>
							</div>
						);
					})}
				</dl>
			</PopoverContent>
		</Popover>
	);
}

/** One thing an agent can do, as a picture of before and after, with its prompt to copy. */
export function CapabilityTile({
	title,
	detail,
	before,
	after,
	prompt,
	tools,
	toolsByName,
	action,
}: CapabilityTileProps) {
	return (
		<li className="capability">
			<div className="capability-frame">
				<figure>
					{before.picture}
					<figcaption>{before.caption}</figcaption>
				</figure>
				<ArrowRightIcon size={16} aria-hidden="true" />
				<figure data-side="after">
					{after.picture}
					<figcaption>{after.caption}</figcaption>
				</figure>
			</div>
			<div className="capability-text">
				<h3>{title}</h3>
				<p>{detail}</p>
				<div className="capability-actions">
					{action || <CopyPromptButton prompt={prompt} subject={title} />}
					<PromptDetails
						title={title}
						prompt={prompt}
						tools={tools}
						toolsByName={toolsByName}
					/>
				</div>
			</div>
		</li>
	);
}
