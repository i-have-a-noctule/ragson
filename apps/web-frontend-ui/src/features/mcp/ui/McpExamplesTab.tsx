import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { Section } from "@/shared/ui/Section";
import { EXAMPLE_PROMPT_GROUPS } from "../model/example-prompts";

export function McpExamplesTab() {
	return (
		<div className="mcp-examples">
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
