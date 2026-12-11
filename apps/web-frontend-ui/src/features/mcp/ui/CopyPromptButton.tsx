import { Check, CircleAlert, Copy } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { useCopyText } from "./useCopyText";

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
