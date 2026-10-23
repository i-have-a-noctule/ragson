import type { RunView } from "../model/run-types";
import { comparesIndexes } from "../model/strategy-runs";

export function IndexChip({
	view,
	indexId,
}: {
	view: RunView;
	indexId: string;
}) {
	if (!comparesIndexes(view)) return null;
	return (
		<span
			className="index-chip"
			title={view.indexDescriptions[indexId] ?? indexId}
		>
			{indexId}
		</span>
	);
}
