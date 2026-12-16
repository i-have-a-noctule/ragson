import { formatInt } from "@/shared/lib/format";
import type { ContendersSummary } from "../model/contender-summary";

/** The contenders of a listed experiment: their markers and their count; the names are the hover text. */
export function ContendersCell({ summary }: { summary: ContendersSummary }) {
	const count = summary.markers.length;
	return (
		<span className="contenders-cell" title={summary.text}>
			<span className="contender-markers" aria-hidden="true">
				{summary.markers.join(" ")}
			</span>
			<span className="data-table-muted">
				{formatInt(count)} {count === 1 ? "contender" : "contenders"}
			</span>
			<span className="sr-only">: {summary.text}</span>
		</span>
	);
}
