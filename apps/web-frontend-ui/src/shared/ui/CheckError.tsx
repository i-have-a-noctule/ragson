import { CircleAlert } from "lucide-react";
import { summarizeCheckError } from "@/shared/lib/connection-status";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";

/** A failed check in one line, its full text on demand. */
export function CheckError({ error }: { error: string }) {
	const { summary, hasDetails } = summarizeCheckError(error);
	return (
		<div className="store-problem check-error">
			<div className="row-problem">
				<CircleAlert aria-hidden="true" />
				<p>
					<span className="row-problem-text">{summary}</span>
				</p>
			</div>
			{hasDetails && (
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
