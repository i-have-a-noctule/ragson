import type { ChunkerName } from "./knowledge-base-types";

// The steps follow packages/sdk/src/ragson_sdk/chunking/chunkers/; the numbers were checked against it.

export type UnitKind = "heading" | "text";
export type UnitTone = "focus" | "dim" | "alert";

export interface SceneUnit {
	id: string;
	text: string;
	kind: UnitKind;
}

export interface UnitState {
	chunks?: number[];
	tone?: UnitTone;
	label?: string;
	joinedWithNext?: boolean;
	showsVector?: boolean;
}

export interface GapState {
	label?: string;
	showsBoundary?: boolean;
	distance?: number;
	isCut?: boolean;
}

export interface RowsStep {
	caption: string;
	detail: string;
	units: Record<string, UnitState>;
	gaps: Record<number, GapState>;
	threshold?: number;
}

export interface ResultChunk {
	text: string;
	label?: string;
}

export interface RowsScene {
	layout: "rows";
	units: SceneUnit[];
	chunkCount: number;
	resultChunks: ResultChunk[];
	steps: RowsStep[];
}

export interface TextWindow {
	start: number;
	end: number;
}

export interface StreamStep {
	caption: string;
	detail: string;
	visibleWindows: number;
}

export interface StreamScene {
	layout: "stream";
	text: string;
	windows: TextWindow[];
	steps: StreamStep[];
}

export interface ChunkerExplainer {
	chunker: ChunkerName;
	exampleParameters: string;
	watchOutFor: string[];
	resultNote?: string;
	scene: RowsScene | StreamScene;
}

const HEADING_SUPPORT = "# Support tiers";
const GOLD_AND_PLATINUM =
	"Gold customers get a first reply within 2 hours. Platinum customers get one within 30 minutes.";
const GOLD = "Gold customers get a first reply within 2 hours.";
const PLATINUM = "Platinum customers get one within 30 minutes.";
const HEADING_ESCALATION = "## Escalation";
const ESCALATE = "Any customer can ask to escalate a ticket to SEV-1.";
const DECIDES = "The Customer Success lead decides within 15 minutes.";
const HEADING_BILLING = "## Billing";
const INVOICES = "Invoices are due within 30 days.";
const LATE_PAYMENT = "Late payment pauses the account after 60 days.";
const BILLING_PARAGRAPH = `${INVOICES} ${LATE_PAYMENT}`;
const ESCALATION_PARAGRAPH = `${ESCALATE} ${DECIDES}`;
const PARAGRAPH_BREAK = "\n\n";

export const SAMPLE_DOCUMENT = [
	HEADING_SUPPORT,
	GOLD_AND_PLATINUM,
	HEADING_ESCALATION,
	ESCALATION_PARAGRAPH,
	HEADING_BILLING,
	BILLING_PARAGRAPH,
].join(PARAGRAPH_BREAK);

const characters = (text: string) => `${text.length} characters`;
const joinedLength = (...pieces: string[]) =>
	pieces.join(PARAGRAPH_BREAK).length;

const heading = (id: string, text: string): SceneUnit => ({
	id,
	text,
	kind: "heading",
});
const prose = (id: string, text: string): SceneUnit => ({
	id,
	text,
	kind: "text",
});

const SENTENCE_UNITS: SceneUnit[] = [
	heading("support", HEADING_SUPPORT),
	prose("gold", GOLD),
	prose("platinum", PLATINUM),
	heading("escalation", HEADING_ESCALATION),
	prose("escalate", ESCALATE),
	prose("decides", DECIDES),
	heading("billing", HEADING_BILLING),
	prose("invoices", INVOICES),
	prose("late", LATE_PAYMENT),
];

const PARAGRAPH_UNITS: SceneUnit[] = [
	heading("support", HEADING_SUPPORT),
	prose("gold-platinum", GOLD_AND_PLATINUM),
	heading("escalation", HEADING_ESCALATION),
	prose("escalation-paragraph", ESCALATION_PARAGRAPH),
	heading("billing", HEADING_BILLING),
	prose("billing-paragraph", BILLING_PARAGRAPH),
];

function sentenceBoundaries(unitCount: number): Record<number, GapState> {
	return Object.fromEntries(
		Array.from({ length: unitCount - 1 }, (_, gapIndex) => [
			gapIndex,
			{ showsBoundary: true },
		]),
	);
}

const RECURSIVE_LIMIT = 100;
const BLANK_LINE_GAPS: Record<number, GapState> = {
	0: { label: "blank line" },
	1: { label: "blank line" },
	2: { label: "blank line" },
	4: { label: "blank line" },
	5: { label: "blank line" },
};
const RECURSIVE_LENGTH_LABELS: Record<string, UnitState> = {
	support: { label: characters(HEADING_SUPPORT) },
	"gold-platinum": { label: characters(GOLD_AND_PLATINUM) },
	escalation: { label: characters(HEADING_ESCALATION) },
	billing: { label: characters(HEADING_BILLING) },
	"billing-paragraph": { label: characters(BILLING_PARAGRAPH) },
};
const RECURSIVE_CHUNKS: Record<string, UnitState> = {
	support: { chunks: [0] },
	"gold-platinum": { chunks: [1] },
	escalation: { chunks: [2] },
	escalate: { chunks: [3] },
	decides: { chunks: [4] },
	billing: { chunks: [5] },
	"billing-paragraph": { chunks: [5] },
};

const RECURSIVE_UNITS: SceneUnit[] = [
	heading("support", HEADING_SUPPORT),
	prose("gold-platinum", GOLD_AND_PLATINUM),
	heading("escalation", HEADING_ESCALATION),
	prose("escalate", ESCALATE),
	prose("decides", DECIDES),
	heading("billing", HEADING_BILLING),
	prose("billing-paragraph", BILLING_PARAGRAPH),
];
const RECURSIVE_RESULT_CHUNKS: ResultChunk[] = [
	{ text: HEADING_SUPPORT },
	{ text: GOLD_AND_PLATINUM },
	{ text: HEADING_ESCALATION },
	{ text: ESCALATE },
	{ text: DECIDES },
	{ text: [HEADING_BILLING, BILLING_PARAGRAPH].join(PARAGRAPH_BREAK) },
];

const recursiveExplainer: ChunkerExplainer = {
	chunker: "recursive",
	exampleParameters: `Chunk size ${RECURSIVE_LIMIT}, overlap 0`,
	watchOutFor: [
		"Headings can end up alone, cut off from the text they introduce.",
		"Overlap only repeats whole pieces that fit inside it, so with long paragraphs it often adds nothing.",
	],
	scene: {
		layout: "rows",
		units: RECURSIVE_UNITS,
		chunkCount: 6,
		resultChunks: RECURSIVE_RESULT_CHUNKS,
		steps: [
			{
				caption: "Start with the whole document",
				detail: `The limit in this example is ${RECURSIVE_LIMIT} characters. Separators are tried in order: blank line, line break, end of sentence, space.`,
				units: { escalate: { joinedWithNext: true } },
				gaps: {},
			},
			{
				caption: "Split on blank lines",
				detail: `Every heading and paragraph becomes a piece. Pieces under ${RECURSIVE_LIMIT} characters are fine. The Escalation paragraph has ${ESCALATION_PARAGRAPH.length}, so it is too long.`,
				units: {
					...RECURSIVE_LENGTH_LABELS,
					escalate: { joinedWithNext: true, tone: "alert" },
					decides: {
						tone: "alert",
						label: `${ESCALATION_PARAGRAPH.length} characters, too long`,
					},
				},
				gaps: BLANK_LINE_GAPS,
			},
			{
				caption: "Too long? Split it with the next separator",
				detail: `It has no line break inside, so the splitter tries the end of a sentence. Both halves now fit: ${ESCALATE.length} and ${DECIDES.length} characters.`,
				units: {
					...RECURSIVE_LENGTH_LABELS,
					escalate: { tone: "focus", label: characters(ESCALATE) },
					decides: { tone: "focus", label: characters(DECIDES) },
				},
				gaps: { ...BLANK_LINE_GAPS, 3: { label: "end of sentence" } },
			},
			{
				caption: "Merge neighbours while they fit",
				detail: `A piece joins its neighbour unless together they pass ${RECURSIVE_LIMIT} characters. The first heading and its paragraph would make ${joinedLength(HEADING_SUPPORT, GOLD_AND_PLATINUM)}, so the heading stays alone. The last heading and paragraph fit together in ${joinedLength(HEADING_BILLING, BILLING_PARAGRAPH)}.`,
				units: RECURSIVE_CHUNKS,
				gaps: BLANK_LINE_GAPS,
			},
			{
				caption: "Result: 6 chunks",
				detail:
					"Every chunk respects the limit and no sentence is cut. The price: two headings ended up alone, without the text they introduce.",
				units: RECURSIVE_CHUNKS,
				gaps: {},
			},
		],
	},
};

const FIXED_SIZE = 100;
const FIXED_OVERLAP = 20;

// Same rule as sliding_window_starts in ragson_sdk/chunking/text_splitting.py: a window is kept only if it adds unseen text.
function slidingWindows(
	totalLength: number,
	windowSize: number,
	overlap: number,
): TextWindow[] {
	const stride = windowSize - overlap;
	const windows: TextWindow[] = [];
	for (let start = 0; start < Math.max(totalLength, 1); start += stride) {
		const addsUnseenText = start === 0 || start + overlap < totalLength;
		if (addsUnseenText)
			windows.push({ start, end: Math.min(start + windowSize, totalLength) });
	}
	return windows;
}

const WORD_CHARACTER = /\w/;

export function windowEdges(text: string, windows: TextWindow[]): number[] {
	const edges = windows.flatMap((window) => [window.start, window.end]);
	return [...new Set(edges)].filter((edge) => edge > 0 && edge < text.length);
}

export function isInsideWord(text: string, position: number): boolean {
	return (
		WORD_CHARACTER.test(text[position - 1] ?? "") &&
		WORD_CHARACTER.test(text[position] ?? "")
	);
}

const FIXED_WINDOWS = slidingWindows(
	SAMPLE_DOCUMENT.length,
	FIXED_SIZE,
	FIXED_OVERLAP,
);
const FIXED_EDGES = windowEdges(SAMPLE_DOCUMENT, FIXED_WINDOWS);
const FIXED_MID_WORD_EDGES = FIXED_EDGES.filter((edge) =>
	isInsideWord(SAMPLE_DOCUMENT, edge),
).length;

const fixedSizeExplainer: ChunkerExplainer = {
	chunker: "fixed_size",
	exampleParameters: `Chunk size ${FIXED_SIZE}, overlap ${FIXED_OVERLAP}`,
	watchOutFor: [
		"Cuts land in the middle of words and sentences.",
		"Headings and paragraphs are ignored, so a chunk can mix two topics.",
	],
	scene: {
		layout: "stream",
		text: SAMPLE_DOCUMENT,
		windows: FIXED_WINDOWS,
		steps: [
			{
				caption: "Treat the document as one long string",
				detail: `Headings, paragraphs and line breaks are just characters: ${SAMPLE_DOCUMENT.length} of them. The window is ${FIXED_SIZE} characters with ${FIXED_OVERLAP} of overlap.`,
				visibleWindows: 0,
			},
			{
				caption: `Cut the first ${FIXED_SIZE} characters`,
				detail: `The cut lands wherever character ${FIXED_SIZE} falls, with no regard for words or sentences.`,
				visibleWindows: 1,
			},
			{
				caption: `Step back ${FIXED_OVERLAP} characters and cut again`,
				detail: `The next window starts ${FIXED_OVERLAP} characters before the previous cut, so that stretch appears in both chunks.`,
				visibleWindows: 2,
			},
			{
				caption: "Repeat until the end",
				detail: `Each window moves forward ${FIXED_SIZE - FIXED_OVERLAP} characters. The last one is shorter because the text runs out.`,
				visibleWindows: FIXED_WINDOWS.length,
			},
			{
				caption: `Result: ${FIXED_WINDOWS.length} chunks`,
				detail: `${FIXED_MID_WORD_EDGES} of the ${FIXED_EDGES.length} places where a chunk starts or ends fall inside a word. Chunks are even in size, but they ignore meaning and structure.`,
				visibleWindows: FIXED_WINDOWS.length,
			},
		],
	},
};

const SENTENCE_FIRST_WINDOW: Record<string, UnitState> = {
	support: { chunks: [0] },
	gold: { chunks: [0] },
	platinum: { chunks: [0] },
};
const SENTENCE_ALL_WINDOWS: Record<string, UnitState> = {
	support: { chunks: [0] },
	gold: { chunks: [0] },
	platinum: { chunks: [0, 1], label: "in chunks 1 and 2" },
	escalation: { chunks: [1] },
	escalate: { chunks: [1, 2], label: "in chunks 2 and 3" },
	decides: { chunks: [2] },
	billing: { chunks: [2, 3], label: "in chunks 3 and 4" },
	invoices: { chunks: [3] },
	late: { chunks: [3] },
};

const sentenceExplainer: ChunkerExplainer = {
	chunker: "sentence",
	exampleParameters: "3 sentences per chunk, 1 sentence overlap",
	watchOutFor: [
		"Chunk length follows sentence length, so sizes vary.",
		"Tables, code and lists have no sentence ends, so they become long run-on chunks.",
	],
	scene: {
		layout: "rows",
		units: SENTENCE_UNITS,
		chunkCount: 4,
		resultChunks: [
			{ text: [HEADING_SUPPORT, GOLD, PLATINUM].join(" ") },
			{ text: [PLATINUM, HEADING_ESCALATION, ESCALATE].join(" ") },
			{ text: [ESCALATE, DECIDES, HEADING_BILLING].join(" ") },
			{ text: [HEADING_BILLING, INVOICES, LATE_PAYMENT].join(" ") },
		],
		steps: [
			{
				caption: "Find sentence boundaries",
				detail:
					"A boundary is a full stop, question mark or exclamation mark followed by a space, or a blank line. Headings count as sentences too.",
				units: {},
				gaps: sentenceBoundaries(SENTENCE_UNITS.length),
			},
			{
				caption: "Take the first 3 sentences",
				detail:
					"The first chunk is simply the first three sentences, whatever their length.",
				units: SENTENCE_FIRST_WINDOW,
				gaps: sentenceBoundaries(SENTENCE_UNITS.length),
			},
			{
				caption: "Slide forward, keeping 1 sentence",
				detail:
					"The next window starts on the last sentence of the previous one, so that sentence lands in both chunks.",
				units: {
					...SENTENCE_FIRST_WINDOW,
					platinum: {
						chunks: [0, 1],
						tone: "focus",
						label: "in chunks 1 and 2",
					},
					escalation: { chunks: [1] },
					escalate: { chunks: [1] },
				},
				gaps: sentenceBoundaries(SENTENCE_UNITS.length),
			},
			{
				caption: "Repeat until the end",
				detail:
					"Each window moves forward 2 sentences: 3 per chunk minus 1 of overlap.",
				units: SENTENCE_ALL_WINDOWS,
				gaps: sentenceBoundaries(SENTENCE_UNITS.length),
			},
			{
				caption: "Result: 4 chunks",
				detail:
					"No sentence is ever cut, and the shared sentences carry context from one chunk to the next. Headings get mixed in as if they were sentences.",
				units: SENTENCE_ALL_WINDOWS,
				gaps: {},
			},
		],
	},
};

const MINIMUM_SECTION = 90;
const SECTION_PATHS = {
	support: "Support tiers",
	escalation: "Support tiers > Escalation",
	billing: "Support tiers > Billing",
};
const HEADINGS_AS_LABELS: Record<string, UnitState> = {
	support: { tone: "dim", label: "used as the label" },
	escalation: { tone: "dim", label: "used as the label" },
	billing: { tone: "dim", label: "used as the label" },
};

const markdownExplainer: ChunkerExplainer = {
	chunker: "markdown_headings",
	exampleParameters: `Minimum section size ${MINIMUM_SECTION}`,
	watchOutFor: [
		"Only as good as the headings: documents without them become one big chunk.",
		"A merged section keeps the label of the section it joined.",
	],
	scene: {
		layout: "rows",
		units: PARAGRAPH_UNITS,
		chunkCount: 3,
		resultChunks: [
			{ text: GOLD_AND_PLATINUM, label: SECTION_PATHS.support },
			{
				text: `${ESCALATION_PARAGRAPH}${PARAGRAPH_BREAK}${PARAGRAPH_BREAK}${BILLING_PARAGRAPH}`,
				label: SECTION_PATHS.escalation,
			},
		],
		steps: [
			{
				caption: "Find the headings",
				detail:
					"Every line that starts with # opens a section. The number of # signs sets its level.",
				units: {
					support: { tone: "focus", label: "level 1" },
					escalation: { tone: "focus", label: "level 2" },
					billing: { tone: "focus", label: "level 2" },
				},
				gaps: {},
			},
			{
				caption: "Each heading opens a section",
				detail:
					"The text under a heading becomes one section. The heading itself is not part of the text: it becomes the label, together with its parents.",
				units: {
					...HEADINGS_AS_LABELS,
					"gold-platinum": { chunks: [0], label: SECTION_PATHS.support },
					"escalation-paragraph": {
						chunks: [1],
						label: SECTION_PATHS.escalation,
					},
					"billing-paragraph": { chunks: [2], label: SECTION_PATHS.billing },
				},
				gaps: {},
			},
			{
				caption: "Small sections merge into the previous one",
				detail: `The minimum section size here is ${MINIMUM_SECTION} characters. The Billing section has ${BILLING_PARAGRAPH.length}, so it is appended to the section before it.`,
				units: {
					...HEADINGS_AS_LABELS,
					"gold-platinum": { chunks: [0], label: SECTION_PATHS.support },
					"escalation-paragraph": {
						chunks: [1],
						label: SECTION_PATHS.escalation,
					},
					"billing-paragraph": {
						chunks: [2],
						tone: "alert",
						label: `${BILLING_PARAGRAPH.length} characters, under ${MINIMUM_SECTION}`,
					},
				},
				gaps: {},
			},
			{
				caption: "Result: 2 chunks",
				detail:
					"Chunks follow the structure of the document and carry their heading path. Side effect: the Billing text now sits under the Escalation label.",
				units: {
					...HEADINGS_AS_LABELS,
					"gold-platinum": { chunks: [0], label: SECTION_PATHS.support },
					"escalation-paragraph": {
						chunks: [1],
						label: SECTION_PATHS.escalation,
					},
					"billing-paragraph": { chunks: [1], label: SECTION_PATHS.escalation },
				},
				gaps: {},
			},
		],
	},
};

const BREAKPOINT_PERCENTILE = 75;
const PERCENT = 100;
const ILLUSTRATIVE_DISTANCES = [0.22, 0.18, 0.71, 0.35, 0.24, 0.78, 0.3, 0.2];

// Same interpolation as percentile() in ragson_sdk/chunking/text_splitting.py.
export function percentile(values: number[], percentileRank: number): number {
	const ordered = [...values].sort((first, second) => first - second);
	const position = ((ordered.length - 1) * percentileRank) / PERCENT;
	const lowerIndex = Math.floor(position);
	const upperIndex = Math.ceil(position);
	return (
		ordered[lowerIndex] +
		(ordered[upperIndex] - ordered[lowerIndex]) * (position - lowerIndex)
	);
}

const SEMANTIC_THRESHOLD = percentile(
	ILLUSTRATIVE_DISTANCES,
	BREAKPOINT_PERCENTILE,
);
const DISTANCE_GAPS: Record<number, GapState> = Object.fromEntries(
	ILLUSTRATIVE_DISTANCES.map((distance, gapIndex) => [gapIndex, { distance }]),
);
const CUT_GAPS: Record<number, GapState> = Object.fromEntries(
	ILLUSTRATIVE_DISTANCES.map((distance, gapIndex) => [
		gapIndex,
		{ distance, isCut: distance > SEMANTIC_THRESHOLD },
	]),
);
const ALL_SENTENCES_EMBEDDED: Record<string, UnitState> = Object.fromEntries(
	SENTENCE_UNITS.map((unit) => [unit.id, { showsVector: true }]),
);
const SEMANTIC_CHUNKS: Record<string, UnitState> = {
	support: { chunks: [0] },
	gold: { chunks: [0] },
	platinum: { chunks: [0] },
	escalation: { chunks: [1] },
	escalate: { chunks: [1] },
	decides: { chunks: [1] },
	billing: { chunks: [2] },
	invoices: { chunks: [2] },
	late: { chunks: [2] },
};

const semanticExplainer: ChunkerExplainer = {
	chunker: "semantic",
	exampleParameters: `Breakpoint percentile ${BREAKPOINT_PERCENTILE}, sentence buffer 1`,
	resultNote:
		"Where real cuts land depends on the embeddings. These chunks follow the illustrative distances above.",
	watchOutFor: [
		"Slow and costly to build: every sentence needs its own embedding.",
		"Where it cuts depends on the embedding model, so results can be hard to predict.",
	],
	scene: {
		layout: "rows",
		units: SENTENCE_UNITS,
		chunkCount: 3,
		resultChunks: [
			{ text: [HEADING_SUPPORT, GOLD, PLATINUM].join(" ") },
			{ text: [HEADING_ESCALATION, ESCALATE, DECIDES].join(" ") },
			{ text: [HEADING_BILLING, INVOICES, LATE_PAYMENT].join(" ") },
		],
		steps: [
			{
				caption: "Split into sentences",
				detail:
					"Same boundaries as the sentence window: full stops, question marks, exclamation marks and blank lines.",
				units: {},
				gaps: sentenceBoundaries(SENTENCE_UNITS.length),
			},
			{
				caption: "Embed every sentence",
				detail:
					"Each sentence is embedded together with 1 neighbour on each side. That smooths out very short sentences, like headings.",
				units: ALL_SENTENCES_EMBEDDED,
				gaps: sentenceBoundaries(SENTENCE_UNITS.length),
			},
			{
				caption: "Measure how far apart neighbours are",
				detail:
					"The distance between two neighbours is 1 minus the cosine similarity of their embeddings. A longer bar means a bigger change of topic. These distances are illustrative.",
				units: ALL_SENTENCES_EMBEDDED,
				gaps: DISTANCE_GAPS,
			},
			{
				caption: "Cut where the change is largest",
				detail: `The breakpoint is the ${BREAKPOINT_PERCENTILE}th percentile of all distances in the document. Every gap past that line becomes a cut.`,
				units: ALL_SENTENCES_EMBEDDED,
				gaps: CUT_GAPS,
				threshold: SEMANTIC_THRESHOLD,
			},
			{
				caption: "Result: 3 chunks, one per topic",
				detail:
					"Chunks follow meaning instead of size. A chunk that grows past the maximum size is split again, so no chunk is ever huge.",
				units: SEMANTIC_CHUNKS,
				gaps: CUT_GAPS,
				threshold: SEMANTIC_THRESHOLD,
			},
		],
	},
};

const PARENT_LIMIT = 240;
const FIRST_PARENT_IDS = [
	"support",
	"gold-platinum",
	"escalation",
	"escalate",
	"decides",
];
const FIRST_PARENT_LENGTH = joinedLength(
	HEADING_SUPPORT,
	GOLD_AND_PLATINUM,
	HEADING_ESCALATION,
	ESCALATION_PARAGRAPH,
);
const LAST_PARENT_LENGTH = joinedLength(HEADING_BILLING, BILLING_PARAGRAPH);
const PARENT_CUT: Record<number, GapState> = {
	4: { label: "next parent", isCut: true },
};
const PARENT_SIZES: Record<string, UnitState> = {
	support: { label: `parent 1, ${FIRST_PARENT_LENGTH} characters` },
	billing: { label: `parent 2, ${LAST_PARENT_LENGTH} characters` },
};

const parentChildExplainer: ChunkerExplainer = {
	chunker: "parent_child",
	exampleParameters: `Parent size ${PARENT_LIMIT}, child size ${RECURSIVE_LIMIT}, small for the example`,
	watchOutFor: [
		"The model reads more text for each match, so every answer costs more tokens.",
		"A parent can hold more than one topic when the sections are short.",
	],
	resultNote:
		"The search reads these small chunks. The model reads the parent around each match.",
	scene: {
		layout: "rows",
		units: RECURSIVE_UNITS,
		chunkCount: 6,
		resultChunks: RECURSIVE_RESULT_CHUNKS,
		steps: [
			{
				caption: "Split the document into parents",
				detail: `Each parent is a large piece of at most ${PARENT_LIMIT} characters, cut on the same separators as the recursive split. This document gives two parents.`,
				units: PARENT_SIZES,
				gaps: PARENT_CUT,
			},
			{
				caption: "Split each parent into children",
				detail: `Each child has at most ${RECURSIVE_LIMIT} characters and no overlap. Only the children are embedded, so each vector stands for one precise fact.`,
				units: RECURSIVE_CHUNKS,
				gaps: PARENT_CUT,
			},
			{
				caption: "The search matches one small child",
				detail:
					"The question is who decides on an escalation. One sentence answers it, and a small chunk matches it better than a long section.",
				units: {
					...RECURSIVE_CHUNKS,
					decides: { chunks: [4], tone: "focus", label: "matched" },
				},
				gaps: PARENT_CUT,
			},
			{
				caption: "The model reads its parent",
				detail:
					"The model gets the whole first parent, so it also knows what the decision is about. Two matches in one parent give that parent one time.",
				units: {
					...Object.fromEntries(
						FIRST_PARENT_IDS.map((id): [string, UnitState] => [
							id,
							{ tone: "focus" },
						]),
					),
					support: { tone: "focus", label: "sent to the model" },
					billing: { tone: "dim" },
					"billing-paragraph": { tone: "dim" },
				},
				gaps: PARENT_CUT,
			},
		],
	},
};

const ONE_SENTENCE_PER_CHUNK: Record<string, UnitState> = Object.fromEntries(
	SENTENCE_UNITS.map((unit, position) => [unit.id, { chunks: [position] }]),
);

const sentenceWindowExplainer: ChunkerExplainer = {
	chunker: "sentence_window",
	exampleParameters: "1 sentence on each side, small for the example",
	watchOutFor: [
		"One chunk per sentence makes a large index, and a contextual index then pays one call per sentence.",
		"Tables, code and lists have no sentence ends, so they become long run-on chunks.",
	],
	resultNote:
		"The search reads one sentence. The model reads the sentences around each match.",
	scene: {
		layout: "rows",
		units: SENTENCE_UNITS,
		chunkCount: SENTENCE_UNITS.length,
		resultChunks: SENTENCE_UNITS.map((unit) => ({ text: unit.text })),
		steps: [
			{
				caption: "Find sentence boundaries",
				detail:
					"A boundary is a full stop, question mark or exclamation mark followed by a space, or a blank line. Headings count as sentences too.",
				units: {},
				gaps: sentenceBoundaries(SENTENCE_UNITS.length),
			},
			{
				caption: "Make one chunk for each sentence",
				detail:
					"Each sentence is embedded on its own, so its vector holds one idea and nothing else.",
				units: ONE_SENTENCE_PER_CHUNK,
				gaps: {},
			},
			{
				caption: "The search matches one sentence",
				detail:
					"The question is who decides on an escalation, and one sentence answers it.",
				units: {
					...ONE_SENTENCE_PER_CHUNK,
					decides: { chunks: [5], tone: "focus", label: "matched" },
				},
				gaps: {},
			},
			{
				caption: "The model reads the window around it",
				detail:
					"The window adds one sentence on each side. Two matches that are close share one window.",
				units: {
					escalate: { tone: "focus" },
					decides: { tone: "focus", label: "sent to the model" },
					billing: { tone: "focus" },
				},
				gaps: {},
			},
		],
	},
};

const WHOLE_DOCUMENT_CHUNK: Record<string, UnitState> = Object.fromEntries(
	PARAGRAPH_UNITS.map((unit) => [unit.id, { chunks: [0] }]),
);

const wholeDocumentExplainer: ChunkerExplainer = {
	chunker: "whole_doc",
	exampleParameters: "No parameters",
	watchOutFor: [
		"Large documents may not fit in the context window.",
		"One embedding for every topic in the document blurs retrieval.",
	],
	scene: {
		layout: "rows",
		units: PARAGRAPH_UNITS,
		chunkCount: 1,
		resultChunks: [{ text: SAMPLE_DOCUMENT }],
		steps: [
			{
				caption: "Take the document as it is",
				detail: `Nothing is split: all ${SAMPLE_DOCUMENT.length} characters, headings included, stay together.`,
				units: {},
				gaps: {},
			},
			{
				caption: "Result: 1 chunk",
				detail:
					"The model always gets the full document with all its context. But one embedding has to stand for every topic, and a long document can overflow the context window.",
				units: WHOLE_DOCUMENT_CHUNK,
				gaps: {},
			},
		],
	},
};

export const CHUNKER_EXPLAINERS: Record<ChunkerName, ChunkerExplainer> = {
	recursive: recursiveExplainer,
	fixed_size: fixedSizeExplainer,
	sentence: sentenceExplainer,
	markdown_headings: markdownExplainer,
	semantic: semanticExplainer,
	parent_child: parentChildExplainer,
	sentence_window: sentenceWindowExplainer,
	whole_doc: wholeDocumentExplainer,
};

export function streamBoundaries(scene: StreamScene): number[] {
	const edges = scene.windows.flatMap((window) => [window.start, window.end]);
	return [...new Set([0, ...edges, scene.text.length])].sort(
		(first, second) => first - second,
	);
}

export function windowsCovering(
	start: number,
	end: number,
	windows: TextWindow[],
): number[] {
	return windows.flatMap((window, windowIndex) =>
		window.start <= start && window.end >= end ? [windowIndex] : [],
	);
}

export function resultChunksOf(explainer: ChunkerExplainer): ResultChunk[] {
	const { scene } = explainer;
	if (scene.layout === "rows") return scene.resultChunks;
	return scene.windows.map((window) => ({
		text: scene.text.slice(window.start, window.end).trim(),
	}));
}

export const laneNumbers = (laneCount: number) =>
	Array.from({ length: laneCount }, (_, lane) => lane);
