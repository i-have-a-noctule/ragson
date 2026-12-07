import { Check, CircleAlert, FlaskConical, RefreshCw } from "lucide-react";

import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { useExperiments } from "../api/experiment-queries";
import { experimentStats } from "../model/experiment-stats";

const TILE_COUNT = 4;

export function ExperimentStatTiles() {
	const experiments = useExperiments();
	if (experiments.isError) return null;
	if (!experiments.data)
		return (
			<StatTiles label="Experiment totals" isLoading>
				{placeholderKeys(TILE_COUNT).map((key) => (
					<span key={key} className="skeleton stat-tile-skeleton" />
				))}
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
