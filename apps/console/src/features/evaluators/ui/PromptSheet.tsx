import { type ReactNode, useId, useState } from "react";
import {
	CheckIcon,
	GaugeIcon,
	type IconComponent,
	ScrollTextIcon,
	XIcon,
} from "@/shared/ui/icons";
import {
	type PromptSyntax,
	promptSegments,
	variableExample,
	variableLabel,
} from "../model/prompt-variables";
import { VARIABLE_CLASS } from "./prompt-dom";

type PromptView = "variables" | "example";

const VIEWS: readonly { view: PromptView; label: string }[] = [
	{ view: "variables", label: "Variables" },
	{ view: "example", label: "Example" },
];

const VIEW_HINTS: Record<PromptView, string> = {
	variables:
		"The AI gets this prompt once for each answer. Ragson fills each variable with the text of that answer.",
	example: "The same prompt with one sample answer in place of the variables.",
};

/** Long passages would hide the sentence that names them. */
const EXAMPLE_MAXIMUM_LENGTH = 110;

const shortExample = (name: string) => {
	const example = variableExample(name).replaceAll("\n\n", " ");
	return example.length > EXAMPLE_MAXIMUM_LENGTH
		? `${example.slice(0, EXAMPLE_MAXIMUM_LENGTH).trimEnd()}...`
		: example;
};

export interface MetricPrompt {
	instruction: string;
	pass: string;
	fail: string;
}

/** The part of the prompt that the user writes now. */
export type PromptPart = "check" | "rules";

interface PromptSheetProps {
	prompt: MetricPrompt;
	/** How the main text and the two rules name a variable. */
	syntax: PromptSyntax;
	ruleSyntax: PromptSyntax;
	variableNames: readonly string[];
	title?: string;
	currentPart?: PromptPart;
	/** The view that shows first. The example is easy to read only for a prompt that names each variable once or twice. */
	initialView?: PromptView;
}

/** The whole evaluation prompt of a metric, top to bottom, as the AI reads it. */
export function PromptSheet({
	prompt,
	syntax,
	ruleSyntax,
	variableNames,
	title = "Evaluation prompt",
	currentPart,
	initialView = "variables",
}: PromptSheetProps) {
	const id = useId();
	const [view, setView] = useState<PromptView>(initialView);
	const textOf = (text: string, textSyntax: PromptSyntax) => (
		<PromptText
			text={text}
			syntax={textSyntax}
			variableNames={variableNames}
			view={view}
		/>
	);
	return (
		<section className="prompt-sheet-section" aria-labelledby={`${id}-title`}>
			<header>
				<h2 id={`${id}-title`}>
					<ScrollTextIcon size={16} aria-hidden="true" />
					{title}
				</h2>
				<div
					className="segmented segmented-compact"
					role="radiogroup"
					aria-label="Show the prompt with"
				>
					{VIEWS.map((option) => (
						<label key={option.view}>
							<input
								type="radio"
								name={`${id}-view`}
								checked={view === option.view}
								onChange={() => setView(option.view)}
							/>
							{option.label}
						</label>
					))}
				</div>
			</header>
			<p className="hint">{VIEW_HINTS[view]}</p>
			<dl className="prompt-sheet">
				<SheetPart
					icon={ScrollTextIcon}
					label="Check"
					isCurrent={currentPart === "check"}
				>
					{textOf(prompt.instruction, syntax)}
				</SheetPart>
				<SheetPart
					icon={CheckIcon}
					label="Pass when"
					isCurrent={currentPart === "rules"}
				>
					{textOf(prompt.pass, ruleSyntax)}
				</SheetPart>
				<SheetPart
					icon={XIcon}
					label="Fail when"
					isCurrent={currentPart === "rules"}
				>
					{textOf(prompt.fail, ruleSyntax)}
				</SheetPart>
				<SheetPart icon={GaugeIcon} label="Score">
					From 0% to 100%: how sure the AI is that the answer passes.
				</SheetPart>
			</dl>
		</section>
	);
}

function SheetPart({
	icon: Icon,
	label,
	isCurrent = false,
	children,
}: {
	icon: IconComponent;
	label: string;
	isCurrent?: boolean;
	children: ReactNode;
}) {
	return (
		<div data-current={isCurrent || undefined}>
			<dt>
				<Icon size={14} aria-hidden="true" />
				{label}
			</dt>
			<dd>{children}</dd>
		</div>
	);
}

function PromptText({
	text,
	syntax,
	variableNames,
	view,
}: {
	text: string;
	syntax: PromptSyntax;
	variableNames: readonly string[];
	view: PromptView;
}) {
	if (text.trim() === "")
		return <span className="prompt-sheet-empty">Not written yet</span>;
	let position = 0;
	return promptSegments(text, syntax, variableNames).map((segment) => {
		const key = position;
		position +=
			segment.kind === "text" ? segment.text.length : segment.raw.length;
		if (segment.kind === "text") return segment.text;
		if (view === "example" && segment.isKnown)
			return (
				<mark
					key={key}
					className="prompt-example"
					title={`${variableLabel(segment.name)}: ${variableExample(segment.name)}`}
				>
					{`"${shortExample(segment.name)}"`}
				</mark>
			);
		return (
			<span
				key={key}
				className={VARIABLE_CLASS}
				data-unknown={segment.isKnown ? undefined : ""}
				title={`Example: ${variableExample(segment.name)}`}
			>
				{variableLabel(segment.name)}
			</span>
		);
	});
}
