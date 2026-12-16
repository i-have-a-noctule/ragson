import { wrapWords } from "@/shared/lib/explainer-text";
import { type VectorBarShape, vectorBars } from "@/shared/lib/vector-bars";
import {
	box,
	COLOR,
	curve,
	type ExplainerScene,
	type ExplainerSceneEntry,
	type ExplainerTimeline,
	group,
	hidden,
	label,
	packet,
	strokePath,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import { CHUNK_CONTEXT_SAMPLE } from "../model/chunk-context-sample";
import type { ChunkContextMode } from "../model/knowledge-base-types";

const DOCUMENT = { x: 24, y: 48, width: 300 };
const READING = { x: 388, width: 264 };
const READING_RIGHT = READING.x + READING.width;
const RESULT = { x: 716, width: 220 };
const LINE_HEIGHT = 17;
const ROW_PADDING = 8;
const ROW_GAP = 6;
const DOCUMENT_LINE_CHARACTERS = 44;
const READING_LINE_CHARACTERS = 38;
const CHARACTERS_PER_SECOND = 60;
const CHUNK_TOP = 190;
const VECTOR_BASELINE = 170;
const VECTOR_HEIGHT = 92;
const VECTOR_BAR_WIDTH = 10;
const VECTOR_BAR_STRIDE = 18;
const VECTOR_SHAPE: VectorBarShape = {
	count: 12,
	minimumPercent: 25,
	rangePercent: 75,
	sampleStride: 5,
};
const TOKEN_SIZE = 8;
const TOKEN_STRIDE = 13;
const TOKENS_PER_ROW = 18;

interface DocumentRow {
	node: SVGGElement;
	fill: SVGRectElement;
	y: number;
	height: number;
	text: string;
	isChunk: boolean;
}

const rowHeightOf = (lineCount: number) =>
	lineCount * LINE_HEIGHT + ROW_PADDING * 2 - 4;

function textBlock(
	parent: Element,
	x: number,
	y: number,
	lines: readonly string[],
	className: string,
) {
	lines.forEach((line, index) => {
		label(parent, x, y + index * LINE_HEIGHT, line, className);
	});
}

function drawDocument(root: SVGSVGElement): DocumentRow[] {
	label(
		root,
		DOCUMENT.x,
		30,
		`DOCUMENT · ${CHUNK_CONTEXT_SAMPLE.fileName}`,
		"diagram-caption",
	);
	let y = DOCUMENT.y;
	return CHUNK_CONTEXT_SAMPLE.passages.map((text) => {
		const isHeading = text.startsWith("#");
		const lines = wrapWords(text, DOCUMENT_LINE_CHARACTERS);
		const height = rowHeightOf(lines.length);
		const node = group(root, DOCUMENT.x, y);
		const fill = box(node, 0, 0, DOCUMENT.width, height, 8, {
			class: "diagram-row",
		});
		textBlock(
			node,
			12,
			ROW_PADDING + 11,
			lines,
			isHeading ? "diagram-label-sm" : "diagram-body",
		);
		const row = {
			node,
			fill,
			y,
			height,
			text,
			isChunk: text === CHUNK_CONTEXT_SAMPLE.chunk,
		};
		y += height + ROW_GAP;
		return row;
	});
}

const chunkRowOf = (rows: DocumentRow[]) =>
	rows.find((row) => row.isChunk) ?? rows[0];

/** The chunk keeps its light and the rest of the document steps back. */
function focusChunk(
	timeline: ExplainerTimeline,
	rows: DocumentRow[],
	at: number,
) {
	for (const row of rows) {
		if (row.isChunk)
			timeline.to(
				row.fill,
				{ fill: [COLOR.nested, COLOR.passageTint] },
				at,
				400,
				"out",
			);
		else timeline.to(row.node, { opacity: [1, 0.35] }, at, 400, "out");
	}
}

/** The box of what the embedding model reads; returns its vertical middle. */
function drawReadChunk(
	timeline: ExplainerTimeline,
	root: SVGSVGElement,
	rows: DocumentRow[],
	at: number,
) {
	const chunkRow = chunkRowOf(rows);
	const lines = wrapWords(CHUNK_CONTEXT_SAMPLE.chunk, READING_LINE_CHARACTERS);
	const height = rowHeightOf(lines.length) + 18;
	const path = strokePath(
		root,
		curve(
			DOCUMENT.x + DOCUMENT.width + 4,
			chunkRow.y + chunkRow.height / 2,
			READING.x - 4,
			CHUNK_TOP + height / 2,
		),
		"diagram-edge-passage",
	);
	timeline.to(path, { draw: [0, 1] }, at, 600);
	packet(timeline, root, path, at + 100, COLOR.passage, 700);
	const chunk = hidden(group(root, READING.x, CHUNK_TOP));
	box(chunk, 0, 0, READING.width, height, 8, { fill: COLOR.passageTint });
	label(chunk, 12, 18, "CHUNK", "diagram-kind", {
		style: `fill:${COLOR.passage}`,
	});
	textBlock(chunk, 12, 37, lines, "diagram-body");
	timeline.show(chunk, at + 600, 400, 8);
	return { middle: CHUNK_TOP + height / 2, bottom: CHUNK_TOP + height };
}

function readingCaption(
	timeline: ExplainerTimeline,
	root: SVGSVGElement,
	at: number,
) {
	const caption = hidden(
		label(root, READING.x, 30, "THE EMBEDDING MODEL READS", "diagram-caption"),
	);
	timeline.show(caption, at, 300);
}

function drawVector(
	timeline: ExplainerTimeline,
	root: SVGSVGElement,
	seed: string,
	from: { x: number; y: number },
	at: number,
) {
	const path = strokePath(
		root,
		curve(
			from.x + 4,
			from.y,
			RESULT.x - 8,
			VECTOR_BASELINE - VECTOR_HEIGHT / 2,
		),
		"diagram-edge",
	);
	timeline.to(path, { draw: [0, 1] }, at, 500);
	packet(timeline, root, path, at + 100, COLOR.strong, 600);
	const caption = hidden(
		label(root, RESULT.x, 30, "VECTOR OF THE CHUNK", "diagram-caption"),
	);
	timeline.show(caption, at + 400, 300);
	for (const bar of vectorBars(seed, VECTOR_SHAPE)) {
		const height = (bar.heightPercent / 100) * VECTOR_HEIGHT;
		const node = hidden(
			group(root, RESULT.x + bar.order * VECTOR_BAR_STRIDE, 0),
		);
		box(node, 0, VECTOR_BASELINE - height, VECTOR_BAR_WIDTH, height, 2, {
			fill: COLOR.body,
		});
		timeline.show(node, at + 600 + bar.order * 40, 300, 10);
	}
}

function drawMatch(
	timeline: ExplainerTimeline,
	root: SVGSVGElement,
	mode: ChunkContextMode,
	at: number,
) {
	const { share, verdict } = CHUNK_CONTEXT_SAMPLE.matches[mode];
	const node = hidden(group(root, RESULT.x, 220));
	label(node, 0, 0, "QUESTION", "diagram-kind", {
		style: `fill:${COLOR.question}`,
	});
	textBlock(
		node,
		0,
		20,
		wrapWords(CHUNK_CONTEXT_SAMPLE.question, 34),
		"diagram-label-sm",
	);
	timeline.show(node, at, 400, 8);
	const meter = hidden(group(root, RESULT.x, 284));
	box(meter, 0, 0, RESULT.width, 6, 3, { class: "diagram-track" });
	const fill = box(meter, 0, 0, 0, 6, 3, { fill: COLOR.question });
	label(meter, 0, 26, verdict, "diagram-label");
	timeline.show(meter, at + 500, 300);
	timeline.to(fill, { width: [0, RESULT.width * share] }, at + 600, 800, "out");
}

const noContextScene: ExplainerScene = (root, timeline) => {
	const rows = drawDocument(root);
	timeline.step(
		0,
		"The strategy cuts the document",
		"Each chunk leaves its document. This one is a single sentence from the Escalation section.",
	);
	focusChunk(timeline, rows, 900);
	let time = 2600;
	timeline.step(
		time,
		"The model reads only the chunk",
		"It does not see the title, the heading or the sentence before. The chunk says who decides, but not what.",
	);
	readingCaption(timeline, root, time);
	const read = drawReadChunk(timeline, root, rows, time);
	time += 2600;
	timeline.step(
		time,
		"The vector holds only that",
		"The vector store keeps one vector for the chunk. It costs no model call.",
	);
	drawVector(
		timeline,
		root,
		CHUNK_CONTEXT_SAMPLE.chunk,
		{ x: READING_RIGHT, y: read.middle },
		time,
	);
	time += 2600;
	timeline.step(
		time,
		"A question can miss it",
		"The question names an escalation, and the chunk does not. The search can put other chunks first.",
	);
	drawMatch(timeline, root, "none", time);
	timeline.step(
		time + 2800,
		"What to remember",
		"None is enough when each chunk says its own subject, such as short documents or whole sections.",
	);
};

const contextualScene: ExplainerScene = (root, timeline) => {
	const rows = drawDocument(root);
	const { context } = CHUNK_CONTEXT_SAMPLE;
	timeline.step(
		0,
		"The strategy cuts the document",
		"The chunk is the same as before: one sentence that does not name its subject.",
	);
	focusChunk(timeline, rows, 900);
	let time = 2600;
	timeline.step(
		time,
		"A model reads the document and the chunk",
		"One model call for each chunk. The model sees the full document, so it knows what the chunk is about.",
	);
	for (const row of rows) {
		if (!row.isChunk)
			timeline.to(row.node, { opacity: [0.35, 1] }, time, 400, "out");
	}
	const read = drawReadChunk(timeline, root, rows, time + 200);
	time += 2600;
	timeline.step(
		time,
		"It writes the context",
		"One or two sentences say where the chunk comes from. They go before the chunk, and the chunk does not change.",
	);
	readingCaption(timeline, root, time);
	const lines = wrapWords(context, READING_LINE_CHARACTERS);
	const height = rowHeightOf(lines.length) + 18;
	const added = hidden(group(root, READING.x, CHUNK_TOP - height - 6));
	box(added, 0, 0, READING.width, height, 8, { fill: COLOR.questionTint });
	label(added, 12, 18, "CONTEXT · 1 MODEL CALL", "diagram-kind", {
		style: `fill:${COLOR.question}`,
	});
	timeline.show(added, time, 300);
	let typingAt = time + 300;
	lines.forEach((line, index) => {
		const text = svg(
			"text",
			{ x: 12, y: 37 + index * LINE_HEIGHT, class: "diagram-body" },
			added,
		);
		const duration = (line.length / CHARACTERS_PER_SECOND) * 1000;
		timeline.to(text, { type: [0, 1] }, typingAt, duration, "linear", {
			full: line,
		});
		typingAt += duration;
	});
	time = typingAt + 900;
	timeline.step(
		time,
		"The vector holds both",
		"The embedding model, the word search and the reranker read the context and the chunk together.",
	);
	drawVector(
		timeline,
		root,
		context,
		{ x: READING_RIGHT, y: (CHUNK_TOP - height + read.bottom) / 2 },
		time,
	);
	time += 2600;
	timeline.step(
		time,
		"The question finds it",
		"The context names the escalation, so the chunk matches the question.",
	);
	drawMatch(timeline, root, "contextual", time);
	timeline.step(
		time + 2800,
		"What to remember",
		"Only the search reads the context. The answer model reads the chunk as the document wrote it.",
	);
};

/** One square for each word: the model gives a vector to every token, not to every chunk. */
function drawTokens(root: SVGSVGElement, row: DocumentRow) {
	const node = hidden(group(root, READING.x, row.y));
	row.text.split(" ").forEach((word, index) => {
		box(
			node,
			(index % TOKENS_PER_ROW) * TOKEN_STRIDE,
			row.height / 2 - TOKEN_SIZE / 2,
			TOKEN_SIZE,
			TOKEN_SIZE,
			2,
			{
				fill: row.isChunk ? COLOR.passage : COLOR.muted,
				"data-word": word,
			},
		);
	});
	return node;
}

const lateChunkingScene: ExplainerScene = (root, timeline) => {
	const rows = drawDocument(root);
	const chunkRow = chunkRowOf(rows);
	timeline.step(
		0,
		"The model reads the document first",
		"The cuts are known, but they wait. A local model reads all the text at once, as far as its limit.",
	);
	rows.forEach((row, index) => {
		timeline.to(
			row.fill,
			{ fill: [COLOR.nested, COLOR.questionTint] },
			900 + index * 180,
			300,
			"out",
		);
	});
	let time = 3000;
	timeline.step(
		time,
		"Every word gets its own vector",
		"Each square is one word. Its vector already holds what the words around it say, such as the heading Escalation.",
	);
	const caption = hidden(
		label(root, READING.x, 30, "VECTORS OF THE WORDS", "diagram-caption"),
	);
	timeline.show(caption, time, 300);
	const tokens = rows.map((row) => ({ row, node: drawTokens(root, row) }));
	tokens.forEach(({ node }, index) => {
		timeline.show(node, time + 200 + index * 120, 300);
	});
	time += 2800;
	timeline.step(
		time,
		"The cut comes after",
		"The words of the chunk stay together. The other words do not go into its vector.",
	);
	for (const { row, node } of tokens) {
		if (!row.isChunk) timeline.to(node, { opacity: [1, 0.2] }, time, 500);
	}
	for (const row of rows) {
		timeline.to(
			row.fill,
			{
				fill: [
					COLOR.questionTint,
					row.isChunk ? COLOR.passageTint : COLOR.nested,
				],
			},
			time,
			500,
			"out",
		);
		if (!row.isChunk) timeline.to(row.node, { opacity: [1, 0.35] }, time, 500);
	}
	time += 2200;
	timeline.step(
		time,
		"Their average is the vector of the chunk",
		"The chunk gets one vector, as with the other options. It costs no model call.",
	);
	drawVector(
		timeline,
		root,
		CHUNK_CONTEXT_SAMPLE.question,
		{
			x: READING.x + chunkRow.text.split(" ").length * TOKEN_STRIDE,
			y: chunkRow.y + chunkRow.height / 2,
		},
		time,
	);
	time += 2600;
	timeline.step(
		time,
		"The question finds it",
		"The chunk does not name the escalation, but its vector knows about it.",
	);
	drawMatch(timeline, root, "late", time);
	timeline.step(
		time + 2800,
		"What to remember",
		"Only the vector changes. A word search and the reranker still read the plain chunk.",
	);
};

export const CHUNK_CONTEXT_SCENES: Readonly<
	Record<ChunkContextMode, ExplainerSceneEntry>
> = {
	none: { scene: noContextScene, approach: "Chunk alone" },
	contextual: { scene: contextualScene, approach: "Context, then chunk" },
	late: { scene: lateChunkingScene, approach: "Read, then cut" },
};
