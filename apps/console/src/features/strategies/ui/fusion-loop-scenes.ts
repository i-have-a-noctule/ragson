import {
	box,
	COLOR,
	type ExplainerScene,
	type ExplainerTimeline,
	group,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	bar,
	caption,
	dim,
	draw,
	FOUND,
	FOUND_TINT,
	line,
	MODEL,
	MODEL_TINT,
	REST,
	text,
} from "@/shared/ui/explainer/explainer-marks";

const ROW_PITCH = 25;

function namedRow(
	root: Element,
	x: number,
	y: number,
	width: number,
	name: string,
	score: string,
) {
	const row = group(root, x, y);
	const frame = box(row, 0, 0, width, 20, 4, { fill: REST });
	text(row, 8, 14, name, { color: COLOR.strong });
	const value = text(row, width - 8, 14, score, {
		anchor: "end",
		mono: true,
		size: 11,
		color: COLOR.muted,
	});
	return { row, frame, value };
}

function rankedList(
	root: Element,
	timeline: ExplainerTimeline,
	x: number,
	title: string,
	entries: readonly (readonly [string, string])[],
	at: number,
) {
	text(root, x, 16, title, { size: 11, color: COLOR.subtle });
	return entries.map(([name, score], index) => {
		const entry = namedRow(root, x, 24 + index * ROW_PITCH, 84, name, score);
		timeline.show(entry.row, at + index * 90, 220, 4);
		return entry;
	});
}

/** Two lists become one: a passage that both lists hold adds two shares and climbs. */
export const rankFusionLoop: ExplainerScene = (root, timeline) => {
	rankedList(
		root,
		timeline,
		12,
		"Meaning",
		[
			["A", "1st"],
			["B", "2nd"],
			["C", "3rd"],
		],
		60,
	);
	rankedList(
		root,
		timeline,
		108,
		"Words",
		[
			["D", "1st"],
			["B", "2nd"],
			["E", "3rd"],
		],
		260,
	);
	text(root, 216, 16, "One list", { size: 11, color: COLOR.subtle });
	// Reciprocal rank fusion with k = 60: 2 / 62, then 1 / 61 for both first places.
	[
		["B", 2 / 62],
		["A", 1 / 61],
		["D", 1 / 61],
	].forEach(([name, score], index) => {
		const y = 24 + index * ROW_PITCH;
		const isShared = index === 0;
		const entry = namedRow(
			root,
			216,
			y,
			92,
			String(name),
			Number(score).toFixed(3),
		);
		const at = 1300 + index * 300;
		timeline.show(entry.row, at, 260, 5);
		if (isShared)
			timeline.to(entry.frame, { fill: [REST, FOUND_TINT] }, at + 200, 260);
	});
	draw(timeline, line(root, 96, 59, 108, 59, FOUND, 2), 900, 200);
	draw(timeline, line(root, 192, 59, 216, 34, FOUND, 2), 1050, 300);
	caption(root, timeline, "B is in both lists, so it goes first", 2200);
};

/** The share of each rank for a low and a high constant, drawn against the share of rank 1. */
export const fusionConstantLoop: ExplainerScene = (root, timeline) => {
	const ranks = [1, 2, 3, 4, 5];
	[5, 60].forEach((constant, column) => {
		const x = 12 + column * 160;
		text(root, x, 16, `k = ${constant}`, { mono: true, color: COLOR.strong });
		ranks.forEach((rank, index) => {
			const y = 26 + index * 17;
			text(root, x, y + 9, String(rank), {
				size: 11,
				mono: true,
				color: COLOR.subtle,
			});
			bar(
				timeline,
				root,
				x + 16,
				y + 1,
				112,
				300 + column * 900 + index * 90,
				(constant + 1) / (constant + rank),
				{ height: 8, color: FOUND },
			);
		});
	});
	caption(
		root,
		timeline,
		"a high k makes the ranks count almost the same",
		2300,
	);
};

/** The heavier list pulls its own first passage to the top. */
export const fusionWeightLoop: ExplainerScene = (root, timeline) => {
	const sides: [string, string, string, number][] = [
		["Meaning", "×2", MODEL, 1],
		["Words", "×1", FOUND, 0.5],
	];
	sides.forEach(([name, weight, color, share], index) => {
		const y = 20 + index * 44;
		text(root, 12, y, name, { color: COLOR.strong });
		text(root, 130, y, weight, { anchor: "end", mono: true, color });
		bar(timeline, root, 12, y + 8, 118, 300 + index * 300, share, {
			height: 8,
			color,
		});
	});
	const first = namedRow(root, 180, 24, 128, "A, by meaning", "");
	const second = namedRow(root, 180, 56, 128, "D, by words", "");
	timeline.to(first.row, { y: [56, 24] }, 1200, 600);
	timeline.to(second.row, { y: [24, 56] }, 1200, 600);
	timeline.to(first.frame, { fill: [REST, MODEL_TINT] }, 1800, 260);
	caption(root, timeline, "the heavier search decides more of the order", 2100);
};

/** One keyword found in three places of a document, each with its own weight. */
export const columnWeightLoop: ExplainerScene = (root, timeline) => {
	const places: [string, string, number][] = [
		["Title", "×3", 1],
		["Heading", "×2", 2 / 3],
		["Text", "×1", 1 / 3],
	];
	places.forEach(([name, weight, share], index) => {
		const y = 14 + index * 34;
		text(root, 12, y + 14, name, { color: COLOR.strong });
		box(root, 70, y + 3, 100, 14, 3, { fill: REST });
		const match = box(root, 78 + index * 14, y + 6, 40, 8, 2, { fill: FOUND });
		timeline.show(hidden(match), 300 + index * 200, 220);
		text(root, 182, y + 14, weight, { mono: true, color: COLOR.muted });
		bar(timeline, root, 214, y + 6, 94, 1100 + index * 250, share, {
			height: 8,
			color: FOUND,
		});
	});
	caption(root, timeline, "the same word counts more in some places", 2100);
};

/** A second model reads each candidate with the question and puts them in a new order. */
export const rerankLoop: ExplainerScene = (root, timeline) => {
	const entries: [string, number, number][] = [
		["Carryover of days", 0.41, 1],
		["Holiday calendar", 0.12, 2],
		["26 days a year", 0.93, 0],
	];
	text(root, 12, 16, "Search order", { size: 11, color: COLOR.subtle });
	text(root, 308, 16, "Score of the reranker", {
		size: 11,
		anchor: "end",
		color: MODEL,
	});
	entries.forEach(([name, score, target], index) => {
		const from = 26 + index * 30;
		const to = 26 + target * 30;
		const entry = group(root, 12, from);
		const frame = box(entry, 0, 0, 170, 24, 5, { fill: REST });
		text(entry, 10, 16, name, { color: COLOR.strong });
		const value = hidden(
			text(entry, 296, 16, score.toFixed(2), {
				anchor: "end",
				mono: true,
				color: MODEL,
			}),
		);
		bar(timeline, entry, 184, 9, 70, 700 + index * 260, score, {
			color: MODEL,
		});
		timeline.show(value, 800 + index * 260);
		timeline.to(entry, { y: [from, to] }, 1900, 600);
		if (target === 0)
			timeline.to(frame, { fill: [REST, FOUND_TINT] }, 2400, 260);
		if (target === 2) dim(timeline, entry, 2400, 0.4);
	});
	caption(root, timeline, "it reads each one again, with the question", 2600);
};

/** The judge rejects a passage, and nothing takes its place. */
export const dropIrrelevantLoop: ExplainerScene = (root, timeline) => {
	const entries: [string, boolean][] = [
		["26 days a year", true],
		["Parking rules", false],
		["Carryover of days", true],
		["Office map", false],
	];
	entries.forEach(([name, helps], index) => {
		const y = 10 + index * 27;
		const at = 500 + index * 280;
		const entry = group(root, 12, y);
		const frame = box(entry, 0, 0, 170, 21, 5, { fill: REST });
		text(entry, 10, 15, name, { color: COLOR.strong });
		const verdict = hidden(
			text(root, 194, y + 15, helps ? "it helps" : "it does not help", {
				color: helps ? FOUND : COLOR.subtle,
			}),
		);
		timeline.show(verdict, at);
		if (helps) timeline.to(frame, { fill: [REST, FOUND_TINT] }, at, 240);
		else {
			dim(timeline, entry, 1900, 0.25);
			timeline.to(entry, { x: [12, 2] }, 1900, 400, "out");
		}
	});
	caption(root, timeline, "two stay, even if the answer may read five", 2300);
};
