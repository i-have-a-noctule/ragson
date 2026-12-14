import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { AgentIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { EXAMPLE_PROMPT_GROUPS, RAGSON_SKILLS } from "../model/example-prompts";

export function McpExamplesTab() {
	return (
		<div className="mcp-examples">
			<div className="mcp-prompt">
				<p className="hint">
					<AgentIcon size={14} /> Claude Code also shows four skills that walk
					an agent through a whole workflow:
				</p>
				<span className="mcp-prompt-tools">
					{RAGSON_SKILLS.map((skill) => (
						<span key={skill} className="tag mc-mono">
							/ragson:{skill}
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
