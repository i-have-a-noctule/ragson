import {
	box,
	COLOR,
	type ExplainerScene,
	group,
	hidden,
	strokePath,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	ANSWER,
	caption,
	chip,
	draw,
	drop,
	FOUND,
	FOUND_TINT,
	light,
	line,
	MODEL,
	MODEL_TINT,
	node,
	REST,
	text,
} from "@/shared/ui/explainer/explainer-marks";

const LINE_WIDTHS = [296, 280, 292, 268, 296, 284, 180];

/** A page of text lines, for a document that is about to be cut. */
function textLines(root: Element, top: number, pitch = 13) {
	return LINE_WIDTHS.map((width, index) =>
		box(root, 12, top + index * pitch, width, 5, 2.5, {
			fill: COLOR.strongBorder,
		}),
	);
}

/** The same text cut with a small and then with a large limit. */
export const chunkSizeLoop: ExplainerScene = (root, timeline) => {
	const rows: [string, number, number][] = [
		["small", 6, 40],
		["large", 2, 136],
	];
	rows.forEach(([name, count, width], row) => {
		const y = 26 + row * 52;
		text(root, 12, y - 8, name, { size: 11, color: COLOR.subtle });
		for (let index = 0; index < count; index++) {
			const piece = group(root, 12 + index * (width + 10), y);
			box(piece, 0, 0, width, 26, 4, { fill: FOUND_TINT });
			for (let textLine = 0; textLine < 2; textLine++)
				box(piece, 6, 7 + textLine * 8, width - 12, 3, 1.5, { fill: FOUND });
			timeline.show(piece, 200 + row * 1000 + index * 110, 260, 4);
		}
	});
	caption(
		root,
		timeline,
		"small finds one fact, large keeps its context",
		2100,
	);
};

/** The end of one chunk comes again at the start of the next. */
export const chunkOverlapLoop: ExplainerScene = (root, timeline) => {
	const first = group(root, 12, 18);
	const firstFrame = box(first, 0, 0, 188, 34, 5, { fill: REST });
	text(first, 10, 21, "Days carry over.", { color: COLOR.strong });
	text(first, 118, 21, "Use them", { color: COLOR.strong });
	const second = group(root, 120, 66);
	const secondFrame = box(second, 0, 0, 188, 34, 5, { fill: REST });
	text(second, 10, 21, "Use them by 31 March.", { color: COLOR.strong });
	timeline.show(first, 60);
	timeline.show(second, 500, 300, 6);
	const shared = hidden(
		box(root, 123, 12, 64, 94, 6, {
			fill: "none",
			stroke: ANSWER,
			"stroke-dasharray": "4 3",
		}),
	);
	timeline.show(shared, 1100);
	timeline.to(firstFrame, { fill: [REST, FOUND_TINT] }, 1300, 260);
	timeline.to(secondFrame, { fill: [REST, FOUND_TINT] }, 1300, 260);
	timeline.show(
		hidden(text(root, 212, 38, "in both chunks", { color: ANSWER })),
		1300,
	);
	caption(root, timeline, "a sentence at the cut stays whole", 2000);
};

/** A section below the minimum joins the one before it. */
export const minimumSectionLoop: ExplainerScene = (root, timeline) => {
	const sections: [string, number, number][] = [
		["# Vacation", 10, 40],
		["# Note", 56, 16],
		["# Sick leave", 78, 34],
	];
	const groups = sections.map(([name, y, height], index) => {
		const section = group(root, 12, y);
		const frame = box(section, 0, 0, 190, height, 4, { fill: REST });
		text(section, 10, Math.min(16, height / 2 + 4), name, {
			mono: true,
			size: 11,
			color: COLOR.strong,
		});
		timeline.show(section, 60 + index * 120);
		return { section, frame };
	});
	const [first, short] = groups;
	timeline.show(
		hidden(text(root, 214, 68, "too short", { color: COLOR.muted })),
		700,
	);
	timeline.to(short.section, { y: [56, 50] }, 1300, 400);
	timeline.to(first.frame, { fill: [REST, FOUND_TINT] }, 1500, 260);
	timeline.to(short.frame, { fill: [REST, FOUND_TINT] }, 1500, 260);
	caption(root, timeline, "a short section joins the one above it", 2000);
};

/** The distance between neighbouring sentences; the cut goes where it passes the line. */
export const breakpointLoop: ExplainerScene = (root, timeline) => {
	const distances = [18, 26, 14, 82, 22, 30, 16, 66, 20];
	const floor = 108;
	distances.forEach((distance, index) => {
		const x = 20 + index * 32;
		const isCut = distance > 56;
		const mark = box(root, x, floor - distance, 20, distance, 3, {
			fill: COLOR.strongBorder,
		});
		timeline.show(hidden(mark), 100 + index * 90, 220);
		if (isCut) {
			timeline.to(mark, { fill: [COLOR.strongBorder, FOUND] }, 1700, 260);
			timeline.show(
				hidden(
					text(root, x + 10, floor - distance - 5, "cut", {
						size: 11,
						anchor: "middle",
						color: FOUND,
					}),
				),
				1800,
			);
		}
	});
	draw(timeline, line(root, 12, 52, 308, 52, ANSWER, 1.5), 1100, 500);
	caption(root, timeline, "cut where the topic jumps above the line", 2200);
};

/** Each sentence is read together with its neighbours. */
export const sentenceBufferLoop: ExplainerScene = (root, timeline) => {
	const centers = [1, 2, 3];
	for (let index = 0; index < 5; index++) {
		box(root, 12 + index * 60, 48, 52, 22, 4, { fill: REST });
		text(root, 38 + index * 60, 63, String(index + 1), {
			anchor: "middle",
			mono: true,
			color: COLOR.strong,
		});
	}
	const reading = group(root, 0, 0);
	box(reading, 8, 42, 180, 34, 7, {
		fill: "none",
		stroke: MODEL,
		"stroke-width": 1.5,
	});
	box(reading, 72, 48, 52, 22, 4, { fill: MODEL, "fill-opacity": 0.35 });
	timeline.show(reading, 200);
	centers.slice(1).forEach((_, step) => {
		timeline.to(
			reading,
			{ x: [step * 60, (step + 1) * 60] },
			900 + step * 700,
			400,
		);
	});
	text(root, 12, 28, "sentences", { size: 11, color: COLOR.subtle });
	caption(root, timeline, "1 neighbour on each side smooths the signal", 2300);
};

/** The search matches the small chunk; the model reads the parent around it. */
export const parentChunkLoop: ExplainerScene = (root, timeline) => {
	const parent = box(root, 6, 8, 308, 104, 7, {
		fill: COLOR.nested,
		stroke: COLOR.strongBorder,
	});
	const lines = textLines(root, 18);
	const child = hidden(
		box(root, 10, 41, 300, 12, 4, {
			fill: "none",
			stroke: FOUND,
			"stroke-width": 1.5,
		}),
	);
	timeline.to(lines[2], { fill: [COLOR.strongBorder, FOUND] }, 600, 260);
	timeline.show(child, 600);
	timeline.to(parent, { stroke: [COLOR.strongBorder, MODEL] }, 1500, 300);
	lines.forEach((textLine, index) => {
		if (index !== 2)
			timeline.to(
				textLine,
				{ fill: [COLOR.strongBorder, MODEL] },
				1500 + index * 60,
				260,
			);
	});
	caption(root, timeline, "search the child, read the parent", 2200);
};

/** One sentence is found, and its neighbours come with it. */
export const sentenceWindowLoop: ExplainerScene = (root, timeline) => {
	const lines = textLines(root, 14, 15);
	timeline.to(lines[3], { fill: [COLOR.strongBorder, FOUND] }, 500, 260);
	[2, 4, 1, 5].forEach((index, order) => {
		timeline.to(
			lines[index],
			{ fill: [COLOR.strongBorder, MODEL] },
			1100 + Math.floor(order / 2) * 500,
			260,
		);
	});
	const reading = strokePath(root, "M4 26 V96", "loop-line", {
		style: `stroke:${MODEL};stroke-width:2`,
	});
	draw(timeline, reading, 1700, 400);
	caption(root, timeline, "window 2: two sentences more on each side", 2200);
};

/** The file and the section go in front of the text of the chunk. */
export const breadcrumbLoop: ExplainerScene = (root, timeline) => {
	const file = chip(root, 12, 14, "sales.pptx", 11);
	const section = chip(root, 12 + file.width + 22, 14, "Regional results", 11);
	timeline.show(file.node, 200);
	draw(timeline, line(root, 12 + file.width + 5, 25, section.x - 5, 25), 500);
	timeline.show(section.node, 600);
	light(timeline, file, 900, MODEL, MODEL_TINT);
	light(timeline, section, 900, MODEL, MODEL_TINT);
	draw(timeline, drop(root, 60, 36, 60, 62, MODEL), 1100, 300);
	const chunk = group(root, 12, 62);
	box(chunk, 0, 0, 296, 46, 6, { fill: REST });
	timeline.show(chunk, 60);
	timeline.show(
		hidden(
			text(chunk, 10, 18, "sales.pptx › Regional results", {
				mono: true,
				size: 11,
				color: MODEL,
			}),
		),
		1400,
	);
	text(chunk, 10, 36, "The north grew the most.", { color: COLOR.strong });
	caption(root, timeline, "now the chunk says where it comes from", 2000);
};

/** One table read as a profile with SQL, or as chunks of rows. */
export const tableStrategyLoop: ExplainerScene = (root, timeline) => {
	for (let row = 0; row < 5; row++)
		for (let column = 0; column < 3; column++)
			box(root, 12 + column * 22, 26 + row * 14, 20, 12, 1, {
				fill: row === 0 ? COLOR.strongBorder : REST,
			});
	draw(timeline, line(root, 84, 42, 112, 30, MODEL), 400, 300);
	const profile = node(root, 114, 14, 74, 30, "Profile", FOUND);
	timeline.show(hidden(profile.node), 600);
	const sql = node(root, 222, 14, 86, 30, "SQL on rows", MODEL, 11);
	draw(timeline, line(root, 188, 29, 222, 29, MODEL), 900, 250);
	timeline.show(hidden(sql.node), 1050);
	draw(timeline, line(root, 84, 70, 112, 84, FOUND), 1500, 300);
	for (let index = 0; index < 3; index++) {
		const piece = group(root, 114 + index * 66, 68);
		box(piece, 0, 0, 58, 32, 4, { fill: FOUND_TINT });
		text(piece, 29, 20, ["1-40", "41-80", "81-120"][index], {
			anchor: "middle",
			mono: true,
			size: 11,
			color: FOUND,
		});
		timeline.show(piece, 1700 + index * 130);
	}
	caption(root, timeline, "above: exact values. below: rows as text", 2300);
};
