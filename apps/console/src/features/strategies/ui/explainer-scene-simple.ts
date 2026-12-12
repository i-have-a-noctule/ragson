import { clipText } from "@/shared/lib/explainer-text";
import {
	box,
	COLOR,
	type ExplainerScene,
	type ExplainerTimeline,
	group,
	hidden,
	label,
	pill,
	strokePath,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	type PassageId,
	SAMPLE_PASSAGES,
	VECTOR_RANKING,
} from "../model/explainer-sample";

const QUERY = { x: 330, y: 180 };
const TOP_K = 5;
const SEARCH_RADIUS = 100;

interface MapPoint {
	id: PassageId;
	x: number;
	y: number;
	side: "left" | "right" | "below";
}

const POINTS: MapPoint[] = [
	{ id: "carryover", x: 308, y: 196, side: "left" },
	{ id: "policy2024", x: 338, y: 166, side: "right" },
	{ id: "entitlement", x: 292, y: 224, side: "left" },
	{ id: "benefits", x: 262, y: 238, side: "left" },
	{ id: "valenciaHolidays", x: 402, y: 240, side: "right" },
	{ id: "sabbatical", x: 226, y: 304, side: "left" },
	{ id: "fiscalCalendar", x: 476, y: 318, side: "below" },
	{ id: "supportHours", x: 520, y: 72, side: "right" },
];

const BACKGROUND_CLUSTERS = [
	{ name: "PRODUCTS", x: 118, y: 112, count: 14, spread: 44 },
	{ name: "ENGINEERING", x: 120, y: 372, count: 11, spread: 34 },
	{ name: "SALES", x: 548, y: 214, count: 8, spread: 26 },
	{ name: "FINANCE", x: 360, y: 392, count: 8, spread: 28 },
];
const GOLDEN_ANGLE = 2.39996;

function drawMap(root: SVGSVGElement) {
	const map = group(root);
	box(map, 20, 20, 580, 420, 12, { class: "diagram-panel" });
	for (let x = 60; x < 600; x += 40) {
		svg("line", { x1: x, y1: 21, x2: x, y2: 439, class: "diagram-grid" }, map);
	}
	for (let y = 60; y < 440; y += 40) {
		svg("line", { x1: 21, y1: y, x2: 599, y2: y, class: "diagram-grid" }, map);
	}
	label(map, 36, 428, "EMBEDDING SPACE · 2D PROJECTION", "diagram-caption");
	for (const cluster of BACKGROUND_CLUSTERS) {
		for (let index = 0; index < cluster.count; index++) {
			const radius = cluster.spread * Math.sqrt((index + 0.5) / cluster.count);
			svg(
				"circle",
				{
					cx: cluster.x + Math.cos(index * GOLDEN_ANGLE) * radius,
					cy: cluster.y + Math.sin(index * GOLDEN_ANGLE) * radius * 0.7,
					r: 2.6,
					class: "diagram-dust",
				},
				map,
			);
		}
		label(
			map,
			cluster.x,
			cluster.y - cluster.spread * 0.7 - 12,
			cluster.name,
			"diagram-caption",
			{ "text-anchor": "middle" },
		);
	}
	label(map, 206, 150, "LEAVE POLICIES", "diagram-caption", {
		"text-anchor": "middle",
	});
	label(map, 520, 50, "CUSTOMERS", "diagram-caption", {
		"text-anchor": "middle",
	});
}

function drawPoints(parent: Element) {
	const dots = new Map<PassageId, SVGCircleElement>();
	for (const point of POINTS) {
		const node = group(parent, point.x, point.y);
		dots.set(point.id, svg("circle", { r: 5, fill: COLOR.body }, node));
		const offsetX =
			point.side === "left" ? -10 : point.side === "right" ? 10 : 0;
		label(
			node,
			offsetX,
			point.side === "below" ? 19 : 4,
			SAMPLE_PASSAGES[point.id].shortLabel,
			"diagram-mono-sm",
			point.side === "left"
				? { "text-anchor": "end" }
				: point.side === "below"
					? { "text-anchor": "middle" }
					: {},
		);
	}
	return dots;
}

function landQuery(timeline: ExplainerTimeline, parent: Element, at: number) {
	const query = hidden(group(parent, QUERY.x, QUERY.y));
	for (const delay of [0, 260]) {
		const ripple = hidden(group(query));
		svg("circle", { r: 26, fill: "none", stroke: COLOR.question }, ripple);
		timeline.to(
			ripple,
			{ scale: [0.2, 1.4], opacity: [0.9, 0] },
			at + 500 + delay,
			900,
			"out",
		);
	}
	svg("circle", { r: 7, fill: COLOR.question }, query);
	svg(
		"circle",
		{ r: 11, fill: "none", stroke: COLOR.question, opacity: 0.5 },
		query,
	);
	label(query, -14, -8, "question", "diagram-question", {
		"text-anchor": "end",
	});
	timeline.to(query, { y: [QUERY.y - 140, QUERY.y] }, at, 700, "out");
	timeline.to(query, { opacity: [0, 1] }, at, 250, "linear");
}

export const simpleScene: ExplainerScene = (root, timeline) => {
	drawMap(root);
	const links = group(root);
	const dots = drawPoints(group(root));
	const overlay = group(root);
	const panel = group(root);
	box(panel, 620, 20, 320, 420, 12, { class: "diagram-panel" });
	const panelTitle = label(panel, 640, 46, "", "diagram-caption");

	timeline.step(
		0,
		"Embed the question",
		"An embedding model turns the question into a vector: a point in the same space as every chunk of the knowledge base. Chunks about similar things sit near each other.",
	);
	landQuery(timeline, overlay, 200);

	let time = 2200;
	timeline.step(
		time,
		"Measure closeness",
		"Cosine similarity compares the question's direction with every chunk's. Close points share meaning, not necessarily words.",
	);
	const ring = hidden(group(links, QUERY.x, QUERY.y));
	svg(
		"circle",
		{
			r: SEARCH_RADIUS,
			fill: COLOR.passageTint,
			stroke: COLOR.passage,
			"stroke-dasharray": "3 4",
		},
		ring,
	);
	timeline.to(ring, { scale: [0.01, 1] }, time, 1300, "out");
	timeline.to(ring, { opacity: [0, 1] }, time, 200, "linear");
	const nearest = VECTOR_RANKING.slice(0, TOP_K);
	nearest.forEach(({ id }, index) => {
		const point = POINTS.find((candidate) => candidate.id === id);
		const dot = dots.get(id);
		if (!point || !dot) return;
		const at = time + 500 + index * 140;
		const link = strokePath(
			links,
			`M${QUERY.x} ${QUERY.y} L${point.x} ${point.y}`,
			"diagram-edge-passage",
		);
		timeline.to(link, { draw: [0, 1] }, at, 450, "out");
		timeline.to(dot, { fill: [COLOR.body, COLOR.passage] }, at, 300, "out");
		timeline.to(dot, { r: [5, 7] }, at, 400, "back");
	});

	time += 2600;
	timeline.to(panelTitle, { text: ["", "TOP 5 · COSINE SIMILARITY"] }, time, 0);
	timeline.step(
		time,
		"Keep the top 5",
		"top_k = 5. The five closest chunks become the context for the answer, in order of similarity.",
	);
	nearest.forEach(({ id, score }, index) => {
		const passage = SAMPLE_PASSAGES[id];
		const row = hidden(group(panel, 632, 62 + index * 46));
		box(row, 0, 0, 296, 40, 8, { class: "diagram-row" });
		label(row, 14, 25, String(index + 1), "diagram-score", {
			style: `fill:${COLOR.subtle}`,
		});
		label(row, 36, 17, passage.label, "diagram-label-sm");
		label(row, 36, 31, clipText(passage.path, 34), "diagram-mono-sm");
		label(row, 284, 25, score.toFixed(2), "diagram-score", {
			"text-anchor": "end",
		});
		if (passage.status === "deprecated") {
			pill(row, 282, -1, "DEPRECATED", COLOR.dropped, "end");
		}
		const at = time + 300 + index * 260;
		timeline.to(row, { opacity: [0, 1], x: [652, 632] }, at, 450, "out");
	});

	time += 2400;
	timeline.step(
		time,
		"The trap",
		"The deprecated 2024 policy sits closest to the question, because it also talks about carrying days over. Vector search measures meaning, so it cannot know that the policy was superseded.",
	);
	const trapDot = dots.get("policy2024");
	if (trapDot) {
		timeline.to(
			trapDot,
			{ fill: [COLOR.passage, COLOR.dropped] },
			time,
			300,
			"out",
		);
	}
	const trap = hidden(
		pill(overlay, 338, 150, "DEPRECATED", COLOR.dropped, "middle"),
	);
	timeline.show(trap, time + 200, 400, 6);

	timeline.step(
		time + 2600,
		"What to remember",
		"Simple RAG is one search and one model call. It is a strong baseline, but it trusts similarity blindly: whatever sounds closest reaches the model, current or not.",
	);
};
