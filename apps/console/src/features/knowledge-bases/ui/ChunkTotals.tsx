import { formatInt } from "@/shared/lib/format";
import { GaugeIcon, HashIcon, RulerIcon } from "@/shared/ui/icons";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { bucketLabel } from "../model/chunking-preview";
import type { ChunkSizeSummary } from "../model/knowledge-base-types";

const TALLEST_BAR = 112;

/** What the settings make of the whole knowledge base: the totals, then the chunks by size. */
export function ChunkTotals({ summary }: { summary: ChunkSizeSummary | null }) {
	if (!summary)
		return (
			<p className="hint">
				Semantic chunking embeds every sentence, so the totals are counted
				during the build. Open a document below to see its real chunks.
			</p>
		);
	const largestBucket = Math.max(
		1,
		...summary.size_buckets.map((bucket) => bucket.chunks),
	);
	return (
		<div className="chunk-totals">
			<StatTiles label="Chunks of the knowledge base">
				<StatTile
					icon={HashIcon}
					label="Chunks"
					value={formatInt(summary.chunks)}
				/>
				<StatTile
					icon={GaugeIcon}
					label="Average"
					value={formatInt(Math.round(summary.average_characters))}
					note="characters"
				/>
				<StatTile
					icon={RulerIcon}
					label="Largest"
					value={formatInt(summary.largest_characters)}
					note="characters"
				/>
			</StatTiles>
			<ol className="chunk-columns" aria-label="Chunks by size in characters">
				{summary.size_buckets.map((bucket) => (
					<li key={bucket.lower_bound_characters}>
						<span className="chunk-column">
							<span className="chunk-column-count">
								{formatInt(bucket.chunks)}
							</span>
							<span
								className="chunk-column-bar"
								style={{
									height: `${(bucket.chunks / largestBucket) * TALLEST_BAR}px`,
								}}
								aria-hidden="true"
							/>
						</span>
						<span className="chunk-column-label">{bucketLabel(bucket)}</span>
					</li>
				))}
			</ol>
		</div>
	);
}
