import { Check, CircleAlert, Copy } from "lucide-react";
import { useCopyText } from "@/shared/hooks/useCopyText";
import { Button } from "@/shared/ui/button";

export function CopyPromptButton({ prompt }: { prompt: string }) {
	const { outcome, copy } = useCopyText();
	const Icon = { idle: Copy, copied: Check, failed: CircleAlert }[outcome];
	const buttonText = {
		idle: "Copy prompt",
		copied: "Copied",
		failed: "Copy failed, select the text",
	}[outcome];
	return (
		<Button type="button" variant="text" onClick={() => void copy(prompt)}>
			<Icon size={14} aria-hidden="true" />
			{buttonText}
		</Button>
	);
}
