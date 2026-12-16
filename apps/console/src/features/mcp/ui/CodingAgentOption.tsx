import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { ChoiceCard } from "@/shared/ui/ChoiceCard";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { AgentIcon, ArrowRightIcon } from "@/shared/ui/icons";
import { useCodingAgentPresence } from "../api/coding-agent-queries";

const NO_AGENT_FACT = "No agent connected";

interface CodingAgentOptionProps {
	/** The radio group the card belongs to. */
	name: string;
	value: string;
	checked: boolean;
	summary: string;
	prompt: string;
	facts?: readonly string[];
	onChoose: () => void;
	/** Shown under the prompt while the card is chosen, such as the progress of the work. */
	children?: ReactNode;
}

/** The first choice of a create flow: a prompt to copy into the coding agent. It runs nothing. */
export function CodingAgentOption({
	name,
	value,
	checked,
	summary,
	prompt,
	facts = [],
	onChoose,
	children,
}: CodingAgentOptionProps) {
	const presence = useCodingAgentPresence();
	const hasNoAgent = presence === "none";
	return (
		<ChoiceCard
			name={name}
			value={value}
			checked={checked}
			icon={<AgentIcon size={16} aria-hidden="true" />}
			title="Use your coding agent"
			summary={summary}
			facts={hasNoAgent ? [NO_AGENT_FACT, ...facts] : facts}
			onChoose={onChoose}
		>
			{checked && (
				<div className="coding-agent-option">
					<p className="coding-agent-prompt">{prompt}</p>
					<p className="coding-agent-prompt-actions">
						<CopyPromptButton prompt={prompt} />
						{hasNoAgent && (
							<Button asChild variant="text">
								<Link to="/mcp">
									Connect an agent
									<ArrowRightIcon size={14} aria-hidden="true" />
								</Link>
							</Button>
						)}
					</p>
					{children}
				</div>
			)}
		</ChoiceCard>
	);
}
