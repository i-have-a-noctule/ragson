import type { ReactNode } from "react";
import type { ChunkerName } from "../model/knowledge-base-types";

const CUT = "2 3";

/** Lines are text, dashes are cuts and a filled line is what decides the cut. */
const GLYPHS: Record<ChunkerName, ReactNode> = {
	recursive: (
		<>
			<path d="M9 8h22M9 13h15M9 23h22M9 28h22M9 33h12" />
			<path d="M5 18h30" strokeDasharray={CUT} />
		</>
	),
	fixed_size: (
		<>
			<path d="M9 9h22M9 14h22M9 23h22M9 32h22" />
			<path d="M5 18.5h30M5 27.5h30" strokeDasharray={CUT} />
		</>
	),
	sentence: (
		<>
			<path d="M9 9h16M9 14h22M9 26h22M9 31h14" />
			<path d="M28 9h.01M27 31h.01" strokeWidth={3} />
			<path d="M5 20h30" strokeDasharray={CUT} />
		</>
	),
	markdown_headings: (
		<>
			<path d="M9 9h9M9 24h9" strokeWidth={3} />
			<path d="M9 14h22M9 29h22M9 34h14" />
			<path d="M5 19h30" strokeDasharray={CUT} />
		</>
	),
	semantic: (
		<>
			<path d="M9 9h14M9 14h18M15 26h16M15 31h12" />
			<path d="M5 25C12 25 14 16 20 18.500S30 21 35 13" strokeDasharray={CUT} />
		</>
	),
	parent_child: (
		<>
			<path d="M6 6h28v28H6Z" strokeDasharray={CUT} />
			<path d="M11 12h18M11 28h18" />
			<path d="M11 20h12" strokeWidth={3} />
		</>
	),
	sentence_window: (
		<>
			<path d="M9 8h22M9 32h22" />
			<path d="M9 14h22M9 26h22" />
			<path d="M9 20h18" strokeWidth={3} />
			<path d="M7 10.500H5v19h2M33 10.500h2v19h-2" />
		</>
	),
	whole_doc: (
		<>
			<path d="M10 11h20M10 16h20M10 21h20M10 26h20M10 31h12" />
			<path d="M5 5h30v31H5Z" strokeDasharray={CUT} />
		</>
	),
};

/** Where a chunk strategy cuts a page, as a small drawing. */
export function ChunkerGlyph({ chunker }: { chunker: ChunkerName }) {
	return (
		<svg className="chunker-glyph" viewBox="0 0 40 40" aria-hidden="true">
			{GLYPHS[chunker]}
		</svg>
	);
}
