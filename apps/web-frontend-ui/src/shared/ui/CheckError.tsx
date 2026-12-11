import { summarizeCheckError } from "@/shared/lib/connection-status";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { AlertIcon } from "@/shared/ui/icons";

interface CheckErrorProps {
	error: string;
	/** A known cause replaces the raw first line, and its fix follows it. */
	cause?: { title: string; fix: string };
}

/** A failed check in one line, its full text on demand. */
export function CheckError({ error, cause }: CheckErrorProps) {
	const { summary, hasDetails } = summarizeCheckError(error);
	return (
		<div className="store-problem check-error">
			<div className="row-problem">
				<AlertIcon aria-hidden="true" />
				<p>
					<span className="row-problem-text">{cause?.title ?? summary}</span>
				</p>
			</div>
			{cause && <p className="check-error-fix">{cause.fix}</p>}
			{(hasDetails || cause) && (
				<Collapsible className="store-problem-details">
					<CollapsibleTrigger>Show details</CollapsibleTrigger>
					<CollapsibleContent>
						<pre>{error}</pre>
					</CollapsibleContent>
				</Collapsible>
			)}
		</div>
	);
}
