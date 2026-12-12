import { formatDateTime } from "@/shared/lib/format";
import { GitCompareArrowsIcon } from "@/shared/ui/icons";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { comparableExperiments } from "../model/experiment-status";
import type { Experiment, ExperimentSummary } from "../model/experiment-types";

/** The one way to compare with another experiment: a picker in the header that opens the comparison. */
export function CompareWithPicker({
	experiment,
	candidates,
	onCompare,
}: {
	experiment: Experiment;
	candidates: ExperimentSummary[];
	onCompare: (otherExperimentId: string) => void;
}) {
	const comparable = comparableExperiments(candidates, experiment);
	return (
		<Select
			value=""
			onValueChange={onCompare}
			disabled={comparable.length === 0}
		>
			<SelectTrigger
				className="compare-with-trigger"
				aria-label="Compare with another experiment"
				title={
					comparable.length === 0
						? "No other completed experiment ran on this knowledge base."
						: undefined
				}
			>
				<GitCompareArrowsIcon size={14} aria-hidden="true" />
				<SelectValue placeholder="Compare with" />
			</SelectTrigger>
			<SelectContent>
				{comparable.map((candidate) => (
					<SelectItem
						key={candidate.experiment_id}
						value={candidate.experiment_id}
					>
						{candidate.name} · {formatDateTime(candidate.created_at)}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
