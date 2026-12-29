import { useCopyText } from "@/shared/hooks/useCopyText";
import { IconButton } from "@/shared/ui/IconButton";
import { AlertIcon, CheckIcon, CopyIcon } from "@/shared/ui/icons";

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
	const buttonIcon = { idle: CopyIcon, copied: CheckIcon, failed: AlertIcon }[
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
