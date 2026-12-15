import type { ChunkContextMode } from "../model/knowledge-base-types";

const VECTOR_HEIGHTS = [14, 24, 9, 19, 28, 12, 22];
const VECTOR_LEFT = 124;
const VECTOR_BASELINE = 46;

const TEXT_LINES: Record<ChunkContextMode, readonly [number, number][]> = {
	none: [
		[24, 48],
		[31, 42],
		[38, 30],
	],
	contextual: [
		[33, 48],
		[40, 42],
		[47, 30],
	],
	late: [
		[9, 48],
		[16, 40],
		[48, 48],
		[55, 26],
	],
};

/** The part of the drawing that the option adds to the plain chunk. */
const ADDED_LINES: Record<ChunkContextMode, readonly [number, number][]> = {
	none: [],
	contextual: [
		[9, 48],
		[16, 34],
	],
	late: [
		[28, 48],
		[35, 34],
	],
};

function Lines({
	lines,
	className,
}: {
	lines: readonly [number, number][];
	className: string;
}) {
	return lines.map(([y, width]) => (
		<rect
			key={y}
			className={className}
			x={28}
			y={y}
			width={width}
			height={3}
			rx={1.5}
		/>
	));
}

/** What the embedding model reads, on the left, and the vector it makes, on the right. */
export function ChunkContextArt({ mode }: { mode: ChunkContextMode }) {
	return (
		<svg className="context-art" viewBox="0 0 168 64" aria-hidden="true">
			{mode === "none" && (
				<rect
					className="context-art-chunk"
					x={20}
					y={16}
					width={64}
					height={32}
					rx={5}
				/>
			)}
			{mode === "contextual" && (
				<>
					<rect
						className="context-art-added"
						x={20}
						y={4}
						width={64}
						height={18}
						rx={5}
					/>
					<rect
						className="context-art-chunk"
						x={20}
						y={25}
						width={64}
						height={32}
						rx={5}
					/>
				</>
			)}
			{mode === "late" && (
				<>
					<rect
						className="context-art-document"
						x={20.75}
						y={2.75}
						width={62.5}
						height={58.5}
						rx={5}
					/>
					<rect
						className="context-art-added"
						x={24}
						y={23}
						width={56}
						height={19}
						rx={4}
					/>
				</>
			)}
			<Lines lines={TEXT_LINES[mode]} className="context-art-text" />
			<Lines lines={ADDED_LINES[mode]} className="context-art-mark" />
			<path className="context-art-arrow" d="M96 32h16m-5-5 5 5-5 5" />
			{VECTOR_HEIGHTS.map((height, order) => (
				<rect
					key={height}
					className="context-art-vector"
					x={VECTOR_LEFT + order * 5}
					y={VECTOR_BASELINE - height}
					width={3}
					height={height}
					rx={1}
				/>
			))}
		</svg>
	);
}
