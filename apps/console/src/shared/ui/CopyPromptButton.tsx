import { useCopyText } from "@/shared/hooks/useCopyText";
import { Button } from "@/shared/ui/button";
import { AlertIcon, CheckIcon, CopyIcon } from "@/shared/ui/icons";

interface CopyPromptButtonProps {
	prompt: string;
	/** Primary when copying the prompt is the main action of the screen, secondary when it is the main action of its region. */
	variant?: "text" | "secondary" | "primary";
	/** Names the prompt for screen readers when a screen holds several copy buttons. */
	subject?: string;
	/** Replaces "Copy prompt" on a screen where the user also writes a prompt. */
	label?: string;
}

export function CopyPromptButton({
	prompt,
	variant = "text",
	subject,
	label = "Copy prompt",
}: CopyPromptButtonProps) {
	const { outcome, copy } = useCopyText();
	const Icon = { idle: CopyIcon, copied: CheckIcon, failed: AlertIcon }[
		outcome
	];
	const buttonText = {
		idle: label,
		copied: "Copied",
		failed: "Copy failed, select the text",
	}[outcome];
	return (
		<Button type="button" variant={variant} onClick={() => void copy(prompt)}>
			<Icon size={14} aria-hidden="true" />
			{buttonText}
			{subject && <span className="sr-only">: {subject}</span>}
		</Button>
	);
}
