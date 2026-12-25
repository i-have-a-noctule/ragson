import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { ChoiceCard } from "@/shared/ui/ChoiceCard";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { ArrowRightIcon } from "@/shared/ui/icons";
import { useCodingAgentPresence } from "../api/coding-agent-queries";
import { CodingAgentMark } from "./CodingAgentMark";

const NO_AGENT_FACT = "No agent connected";

type CopyVariant = "primary" | "secondary";

interface CodingAgentPromptProps {
	prompt: string;
	copyVariant: CopyVariant;
	hasNoAgent: boolean;
	/** Shown under the prompt, such as the progress of the work. */
	children?: ReactNode;
}

/** The prompt to copy into the coding agent, and the way to connect one when none was seen. It runs nothing. */
function CodingAgentPrompt({
	prompt,
	copyVariant,
	hasNoAgent,
	children,
}: CodingAgentPromptProps) {
	return (
		<div className="coding-agent-option">
			<div className="coding-agent-prompt-actions">
				<CopyPromptButton prompt={prompt} variant={copyVariant} />
				{hasNoAgent && (
					<Button asChild variant="text">
						<Link to="/mcp">
							Connect an agent
							<ArrowRightIcon size={14} aria-hidden="true" />
						</Link>
					</Button>
				)}
			</div>
			<Collapsible className="coding-agent-prompt-disclosure">
				<CollapsibleTrigger>Show prompt</CollapsibleTrigger>
				<CollapsibleContent>
					<p className="coding-agent-prompt">{prompt}</p>
				</CollapsibleContent>
			</Collapsible>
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
	/** Secondary when the step bar of the screen keeps its own primary action. */
	copyVariant?: CopyVariant;
	disabled?: boolean;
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
	copyVariant = "primary",
	disabled,
	onChoose,
	children,
}: CodingAgentOptionProps) {
	const hasNoAgent = useCodingAgentPresence() === "none";
	return (
		<ChoiceCard
			name={name}
			value={value}
			checked={checked}
			disabled={disabled}
			icon={<CodingAgentMark />}
			title="Use your coding agent"
			summary={summary}
			facts={hasNoAgent ? [NO_AGENT_FACT, ...facts] : facts}
			onChoose={onChoose}
		>
			{checked && (
				<CodingAgentPrompt
					prompt={prompt}
					copyVariant={copyVariant}
					hasNoAgent={hasNoAgent}
				>
					{children}
				</CodingAgentPrompt>
			)}
		</ChoiceCard>
	);
}
