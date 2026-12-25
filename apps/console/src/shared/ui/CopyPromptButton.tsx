import { useCopyText } from "@/shared/hooks/useCopyText";
import { Button } from "@/shared/ui/button";
import { AlertIcon, CheckIcon, CopyIcon } from "@/shared/ui/icons";

interface CopyPromptButtonProps {
	prompt: string;
	/** Primary when copying the prompt is the main action of the screen, secondary when it is the main action of its region. */
	variant?: "text" | "secondary" | "primary";
}

export function CopyPromptButton({
	prompt,
	variant = "text",
}: CopyPromptButtonProps) {
	const { outcome, copy } = useCopyText();
	const Icon = { idle: CopyIcon, copied: CheckIcon, failed: AlertIcon }[
		outcome
	];
	const buttonText = {
		idle: "Copy prompt",
		copied: "Copied",
		failed: "Copy failed, select the text",
	}[outcome];
	return (
		<Button type="button" variant={variant} onClick={() => void copy(prompt)}>
			<Icon size={14} aria-hidden="true" />
			{buttonText}
		</Button>
	);
}
