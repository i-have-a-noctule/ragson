import { Check, Copy } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { useCopyText } from "./useCopyText";

export function CopyPromptButton({ prompt }: { prompt: string }) {
	const { copied, copy } = useCopyText();
	const Icon = copied ? Check : Copy;
	return (
		<Button type="button" variant="text" onClick={() => void copy(prompt)}>
			<Icon size={14} aria-hidden="true" />
			{copied ? "Copied" : "Copy prompt"}
		</Button>
	);
}
