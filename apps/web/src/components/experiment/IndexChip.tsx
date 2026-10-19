import { comparesIndexes } from '@/lib/run/runs';
import type { RunView } from '@/lib/run/schemas';

export function IndexChip({ view, indexId }: { view: RunView; indexId: string }) {
	if (!comparesIndexes(view)) return null;
	return (
		<span className="index-chip" title={view.indexDescriptions[indexId] ?? indexId}>
			{indexId}
		</span>
	);
}
