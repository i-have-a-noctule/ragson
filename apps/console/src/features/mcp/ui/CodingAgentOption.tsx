import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { ChoiceCard } from "@/shared/ui/ChoiceCard";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import { AgentIcon, ArrowRightIcon } from "@/shared/ui/icons";
import { useCodingAgentPresence } from "../api/coding-agent-queries";

const NO_AGENT_FACT = "No agent connected";

interface CodingAgentPromptProps {
	prompt: string;
	/** Inside a card the tag sits with the card facts, so the body leaves it out. */
	showsPresenceTag?: boolean;
	/** False when the step bar of the screen holds Copy prompt as its primary action. */
	hasCopyButton?: boolean;
	/** Shown under the prompt, such as the progress of the work. */
	children?: ReactNode;
}

/** The prompt to copy into the coding agent, and the way to connect one when none was seen. It runs nothing. */
export function CodingAgentPrompt({
	prompt,
	showsPresenceTag = true,
	hasCopyButton = true,
	children,
}: CodingAgentPromptProps) {
	const hasNoAgent = useCodingAgentPresence() === "none";
	return (
		<div className="coding-agent-option">
			{hasNoAgent && showsPresenceTag && (
				<span className="tags">
					<span className="tag">{NO_AGENT_FACT}</span>
				</span>
			)}
			<p className="coding-agent-prompt">{prompt}</p>
			{(hasCopyButton || hasNoAgent) && (
				<p className="coding-agent-prompt-actions">
					{hasCopyButton && <CopyPromptButton prompt={prompt} />}
					{hasNoAgent && (
						<Button asChild variant="text">
							<Link to="/mcp">
								Connect an agent
								<ArrowRightIcon size={14} aria-hidden="true" />
							</Link>
						</Button>
					)}
				</p>
			)}
			{children}
		</div>
	);
}

interface CodingAgentOptionProps {
	/** The radio group the card belongs to. */
	name: string;
	value: string;
	checked: boolean;
	summary: string;
	prompt: string;
	facts?: readonly string[];
	/** False when the step bar of the screen holds Copy prompt as its primary action. */
	hasCopyButton?: boolean;
	onChoose: () => void;
	children?: ReactNode;
}

/** The first card of a create flow: "Use your coding agent", with its prompt while it is chosen. */
export function CodingAgentOption({
	name,
	value,
	checked,
	summary,
	prompt,
	facts = [],
	hasCopyButton = true,
	onChoose,
	children,
}: CodingAgentOptionProps) {
	const hasNoAgent = useCodingAgentPresence() === "none";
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
				<CodingAgentPrompt
					prompt={prompt}
					showsPresenceTag={false}
					hasCopyButton={hasCopyButton}
				>
					{children}
				</CodingAgentPrompt>
			)}
		</ChoiceCard>
	);
}
