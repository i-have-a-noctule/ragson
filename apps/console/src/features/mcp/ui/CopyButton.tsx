import { useCopyText } from "@/shared/hooks/useCopyText";
import { Button } from "@/shared/ui/button";
import { AlertIcon, CheckIcon, CopyIcon } from "@/shared/ui/icons";

interface CopyButtonProps {
	text: string;
	label: string;
	variant: "primary" | "text";
}

export function CopyButton({ text, label, variant }: CopyButtonProps) {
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
		<Button type="button" variant={variant} onClick={() => void copy(text)}>
			<Icon size={variant === "primary" ? 16 : 14} aria-hidden="true" />
			{buttonText}
		</Button>
	);
}
