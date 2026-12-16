import { formatInt } from "@/shared/lib/format";
import { highlightedOverlapLengths } from "../model/chunking-preview";
import type { ChunkPreview } from "../model/knowledge-base-types";

const PERCENT = 100;
const BAR_DECIMAL_PLACES = 1;

const barStyle = (percent: number) => ({
	width: `${percent.toFixed(BAR_DECIMAL_PLACES)}%`,
});

function Chunk({
	chunk,
	overlapLength,
	sizeScale,
}: {
	chunk: ChunkPreview;
	overlapLength: number;
	sizeScale: number;
}) {
	const widthPercent =
		sizeScale > 0
			? Math.min((chunk.characters / sizeScale) * PERCENT, PERCENT)
			: 0;
	return (
		<li className="preview-chunk">
			<div className="preview-chunk-head">
				<span className="tool-index">{chunk.ordinal + 1}</span>
				<span className="preview-chunk-size">
					{formatInt(chunk.characters)} characters
				</span>
				<span className="bar" aria-hidden="true">
					<span style={barStyle(widthPercent)} />
				</span>
			</div>
			{chunk.heading_path && (
				<span className="chunk-heading">{chunk.heading_path}</span>
			)}
			<pre className="chunk-text">
				{overlapLength > 0 && (
					<mark className="overlap" title="Repeated from the previous chunk">
						{chunk.text.slice(0, overlapLength)}
					</mark>
				)}
				{chunk.text.slice(overlapLength)}
			</pre>
		</li>
	);
}

export function PreviewedChunks({
	chunks,
	sizeScale,
}: {
	chunks: ChunkPreview[];
	sizeScale: number;
}) {
	const overlapLengths = highlightedOverlapLengths(chunks);
	if (chunks.length === 0)
		return (
			<p className="hint">
				This document produces no chunks: its body is empty.
			</p>
		);
	return (
		<ol className="preview-chunks">
			{chunks.map((chunk, position) => (
				<Chunk
					key={chunk.ordinal}
					chunk={chunk}
					overlapLength={overlapLengths[position]}
					sizeScale={sizeScale}
				/>
			))}
		</ol>
	);
}
