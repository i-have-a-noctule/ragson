import { Check, CircleAlert, FlaskConical, RefreshCw } from "lucide-react";
import { Loader } from "@/shared/ui/Loader";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { useExperiments } from "../api/experiment-queries";
import { experimentStats } from "../model/experiment-stats";

export function ExperimentStatTiles() {
	const experiments = useExperiments();
	if (experiments.isError) return null;
	if (!experiments.data)
		return (
			<StatTiles label="Experiment totals" isLoading>
				<Loader size="inline" motion="trace" label="Loading the totals" />
			</StatTiles>
		);
	const stats = experimentStats(experiments.data);
	return (
		<StatTiles label="Experiment totals">
			<StatTile icon={FlaskConical} label="Experiments" value={stats.total} />
			<StatTile
				icon={RefreshCw}
				label="In progress"
				value={stats.active}
				note="Running or queued"
			/>
			<StatTile
				icon={Check}
				label="Completed"
				value={stats.completed}
				tone={stats.completed > 0 ? "brand" : undefined}
			/>
			<StatTile
				icon={CircleAlert}
				label="Failed"
				value={stats.failed}
				tone={stats.failed > 0 ? "alert" : undefined}
			/>
		</StatTiles>
	);
}
