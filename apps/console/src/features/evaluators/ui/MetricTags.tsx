import { TrophyIcon } from "@/shared/ui/icons";
import { VERDICT_CRITERION } from "../model/judge-criteria";
import type { Metric } from "../model/metrics";

/** What sets a metric apart: it picks the winner, or the user wrote or changed its prompt. */
export function MetricTags({
	metric,
	isEdited,
}: {
	metric: Metric;
	isEdited: boolean;
}) {
	return (
		<>
			{metric.id === VERDICT_CRITERION && (
				<span
					className="tag metric-winner-tag"
					title="The contender with the best score on this metric wins the experiment"
				>
					<TrophyIcon size={12} aria-hidden="true" />
					Picks the winner
				</span>
			)}
			{metric.scorer === "written_by_you" && (
				<span className="tag tag-changed" title="You wrote this metric">
					Yours
				</span>
			)}
			{isEdited && (
				<span
					className="tag tag-changed"
					title="You changed the default prompt"
				>
					Changed
				</span>
			)}
		</>
	);
}
