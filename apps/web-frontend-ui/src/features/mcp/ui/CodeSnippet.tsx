import { Check, Copy } from "lucide-react";
import { IconButton } from "@/shared/ui/IconButton";
import { useCopyText } from "./useCopyText";

interface CodeSnippetProps {
	code: string;
	label: string;
}

export function CodeSnippet({ code, label }: CodeSnippetProps) {
	const { copied, copy } = useCopyText();
	return (
		<div className="code-snippet">
			<pre>
				<code>{code}</code>
			</pre>
			<IconButton
				icon={copied ? Check : Copy}
				label={copied ? "Copied" : `Copy ${label.toLowerCase()}`}
				onClick={() => void copy(code)}
			/>
		</div>
	);
}
