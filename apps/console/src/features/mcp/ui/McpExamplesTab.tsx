import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { AgentIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import {
	EXAMPLE_PROMPT_GROUPS,
	RAGSON_SKILL_ACTIONS,
} from "../model/example-prompts";

export function McpExamplesTab() {
	return (
		<div className="mcp-examples">
			<div className="mcp-prompt">
				<p className="hint">
					<AgentIcon size={14} /> The ragson skill walks an agent through each
					whole workflow, one action at a time:
				</p>
				<span className="mcp-prompt-tools">
					{RAGSON_SKILL_ACTIONS.map((action) => (
						<span key={action} className="tag mc-mono">
							{action}
						</span>
					))}
				</span>
			</div>
			{EXAMPLE_PROMPT_GROUPS.map((group) => (
				<Section
					key={group.id}
					icon={group.icon}
					title={group.title}
					titleId={`mcp-examples-${group.id}`}
				>
					<ul className="mcp-prompts">
						{group.prompts.map((prompt) => (
							<li key={prompt.text} className="mcp-prompt">
								<p className="mcp-prompt-text">{prompt.text}</p>
								<span className="mcp-prompt-tools">
									{prompt.tools.map((tool) => (
										<span key={tool} className="tag mc-mono">
											{tool}
										</span>
									))}
								</span>
								<CopyPromptButton prompt={prompt.text} />
							</li>
						))}
					</ul>
				</Section>
			))}
		</div>
	);
}
