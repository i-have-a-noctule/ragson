import { cn } from "@/shared/lib/cn";
import { indexLabelOf, indexLabelSource } from "../model/index-label";
import type { IndexOptions } from "../model/index-options";
import type { ChunkingConfig } from "../model/knowledge-base-types";

/** An index by its short label, with a count of the parts the label leaves out; the full id shows on hover. */
export function IndexName({
	indexId,
	chunking,
	options,
	className,
}: {
	indexId: string;
	/** The chunking the server sends with an index, which names the `default` index. */
	chunking?: ChunkingConfig | null;
	/** The options the server sends with an index, for the same reason. */
	options?: IndexOptions;
	className?: string;
}) {
	const { text, hiddenParts } = indexLabelOf(indexId, chunking, options);
	const source = indexLabelSource(indexId, chunking, options);
	return (
		<span className={cn("index-name", className)} title={source}>
			<span className="index-name-text">{text}</span>
			{hiddenParts > 0 && (
				<span className="index-chip mc-mono">
					+{hiddenParts}
					<span className="sr-only"> more settings in {source}</span>
				</span>
			)}
		</span>
	);
}
