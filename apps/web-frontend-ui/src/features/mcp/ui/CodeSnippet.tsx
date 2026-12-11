import { Check, CircleAlert, Copy } from "lucide-react";
import { useCopyText } from "@/shared/hooks/useCopyText";
import { IconButton } from "@/shared/ui/IconButton";

interface CodeSnippetProps {
	code: string;
	label: string;
}

export function CodeSnippet({ code, label }: CodeSnippetProps) {
	const { outcome, copy } = useCopyText();
	const buttonLabel = {
		idle: `Copy ${label.toLowerCase()}`,
		copied: "Copied",
		failed: "Copy failed, select the text",
	}[outcome];
	const buttonIcon = { idle: Copy, copied: Check, failed: CircleAlert }[
		outcome
	];
	return (
		<div className="code-snippet">
			<pre>
				<code>{code}</code>
			</pre>
			<IconButton
				icon={buttonIcon}
				label={buttonLabel}
				onClick={() => void copy(code)}
			/>
		</div>
	);
}
