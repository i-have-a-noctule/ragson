import { clipText } from "@/shared/lib/explainer-text";
import {
	box,
	COLOR,
	type ExplainerScene,
	group,
	hidden,
	label,
	packet,
	pill,
	strokePath,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import { SAMPLE_QUESTION } from "../model/explainer-sample";

// Mirrors the knowledge graph defaults in ragson_sdk/retrieval/schemas.py (max_hops 1, decay 0.5).
const NEIGHBOR_SCORE_DECAY = 0.5;
const BEST_SEED_SCORE = 0.86;
const NEIGHBOR_SCORE = BEST_SEED_SCORE * NEIGHBOR_SCORE_DECAY;

type ConceptId =
	| "pto"
	| "pto2024"
	| "fiscal"
	| "valencia"
	| "parental"
	| "benefits"
	| "glossary"
	| "changeFreeze"
	| "supportHours"
	| "remoteWork"
	| "sabbatical";

interface Concept {
	x: number;
	y: number;
	radius: number;
	title: string;
	hops: 0 | 1 | 2;
}

const CONCEPTS: Record<ConceptId, Concept> = {
	pto: { x: 430, y: 190, radius: 30, title: "PTO policy", hops: 0 },
	pto2024: { x: 270, y: 110, radius: 24, title: "PTO policy 2024", hops: 0 },
	fiscal: { x: 610, y: 105, radius: 24, title: "Fiscal calendar", hops: 1 },
	valencia: { x: 620, y: 285, radius: 24, title: "Valencia holidays", hops: 1 },
	parental: { x: 440, y: 322, radius: 22, title: "Parental leave", hops: 1 },
	benefits: { x: 255, y: 290, radius: 22, title: "Benefits overview", hops: 1 },
	glossary: { x: 800, y: 70, radius: 16, title: "Glossary", hops: 2 },
	changeFreeze: { x: 810, y: 175, radius: 16, title: "Change freeze", hops: 2 },
	supportHours: { x: 805, y: 320, radius: 16, title: "Support hours", hops: 2 },
	remoteWork: { x: 100, y: 345, radius: 16, title: "Remote work", hops: 2 },
	sabbatical: { x: 92, y: 220, radius: 16, title: "Sabbatical", hops: 2 },
};

const CONCEPT_IDS: ConceptId[] = [
	"pto",
	"pto2024",
	"fiscal",
	"valencia",
	"parental",
	"benefits",
	"glossary",
	"changeFreeze",
	"supportHours",
	"remoteWork",
	"sabbatical",
];
const UNVISITED: ConceptId[] = CONCEPT_IDS.filter(
	(id) => CONCEPTS[id].hops === 2,
);
const SEEDS: { target: ConceptId; score: string }[] = [
	{ target: "pto", score: "0.84 · 0.79" },
	{ target: "pto2024", score: "0.86" },
];

const LINKS: [ConceptId, ConceptId][] = [
	["pto", "pto2024"],
	["pto", "fiscal"],
	["pto", "valencia"],
	["pto", "parental"],
	["pto", "benefits"],
	["fiscal", "glossary"],
	["fiscal", "changeFreeze"],
	["valencia", "supportHours"],
	["benefits", "remoteWork"],
	["benefits", "sabbatical"],
];

const RANKING = [
	{ title: "PTO policy 2024", score: 0.86, kind: "seed" },
	{ title: "PTO carryover", score: 0.84, kind: "seed" },
	{ title: "PTO entitlement", score: 0.79, kind: "seed" },
	{ title: "Fiscal calendar", score: NEIGHBOR_SCORE, kind: "hop" },
	{ title: "Valencia holidays", score: NEIGHBOR_SCORE, kind: "hop" },
	{ title: "Parental leave", score: NEIGHBOR_SCORE, kind: "hop" },
	{ title: "Benefits overview", score: NEIGHBOR_SCORE, kind: "hop" },
];
const TOP_K = 5;

const linkPath = (from: Concept, to: Concept) => {
	const angle = Math.atan2(to.y - from.y, to.x - from.x);
	const x1 = from.x + Math.cos(angle) * from.radius;
	const y1 = from.y + Math.sin(angle) * from.radius;
	const x2 = to.x - Math.cos(angle) * to.radius;
	const y2 = to.y - Math.sin(angle) * to.radius;
	return `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`;
};

export const knowledgeGraphScene: ExplainerScene = (root, timeline) => {
	const boundary = hidden(group(root, 440, 195));
	svg(
		"ellipse",
		{
			rx: 270,
			ry: 172,
			fill: "none",
			stroke: COLOR.question,
			"stroke-dasharray": "4 6",
			opacity: 0.7,
		},
		boundary,
	);
	pill(boundary, 0, -172, "MAX_HOPS = 1", COLOR.question, "middle");
	const edges = group(root);
	const nodesLayer = group(root);
	const packets = group(root);
	const overlay = group(root);

	const edgeOf = new Map<string, SVGPathElement>();
	for (const [from, to] of LINKS) {
		const edge = strokePath(
			edges,
			linkPath(CONCEPTS[from], CONCEPTS[to]),
			"diagram-edge",
		);
		edgeOf.set(`${from}-${to}`, edge);
		timeline.to(edge, { draw: [0, 1] }, 300, 900, "out");
	}
	const circles = new Map<
		ConceptId,
		{ node: SVGGElement; circle: SVGCircleElement }
	>();
	for (const id of CONCEPT_IDS) {
		const concept = CONCEPTS[id];
		const node = hidden(group(nodesLayer, concept.x, concept.y));
		const circle = svg(
			"circle",
			{ r: concept.radius, fill: COLOR.nested, stroke: COLOR.strongBorder },
			node,
		);
		label(node, 0, concept.radius + 15, concept.title, "diagram-mono-sm", {
			"text-anchor": "middle",
		});
		timeline.to(
			node,
			{ opacity: [0, concept.hops === 2 ? 0.45 : 1], scale: [0.6, 1] },
			200 + concept.hops * 150,
			600,
			"out",
		);
		circles.set(id, { node, circle });
	}
	timeline.step(
		0,
		"The knowledge base is also a graph",
		"Every concept is a node. When one concept's text links to another, the graph store keeps that link as an edge. The graph knows who links to whom, not what anything means.",
	);

	const question = hidden(group(overlay, 24, 24));
	box(question, 0, 0, 190, 46, 10, {
		fill: COLOR.questionTint,
		stroke: COLOR.question,
	});
	label(question, 12, 18, "QUESTION", "diagram-kind", {
		style: `fill:${COLOR.question}`,
	});
	label(question, 12, 35, clipText(SAMPLE_QUESTION, 30), "diagram-question");
	timeline.show(question, 1300, 400);

	let time = 1800;
	timeline.step(
		time,
		"Vector search picks the seeds",
		"The search runs first, like simple RAG. Its best chunks are the seeds: two chunks of the current PTO policy and the 2024 policy. This example uses seed_chunk_count = 3 (the default is 5).",
	);
	for (const { target, score } of SEEDS) {
		const concept = CONCEPTS[target];
		const beam = strokePath(
			overlay,
			`M214 47 Q${(214 + concept.x) / 2} ${concept.y - 60} ${concept.x} ${concept.y - concept.radius}`,
			"diagram-edge-question",
		);
		timeline.to(beam, { draw: [0, 1] }, time + 200, 700, "out");
		packet(timeline, overlay, beam, time + 300, COLOR.question, 800, 4);
		const entry = circles.get(target);
		if (entry) {
			timeline.to(
				entry.circle,
				{
					fill: [COLOR.nested, COLOR.passageTint],
					stroke: [COLOR.strongBorder, COLOR.passage],
				},
				time + 1000,
				400,
			);
			timeline.to(entry.node, { scale: [1, 1.12] }, time + 1000, 250, "out");
			timeline.to(entry.node, { scale: [1.12, 1] }, time + 1250, 300, "out");
		}
		const tag = hidden(
			pill(
				overlay,
				concept.x,
				concept.y - concept.radius - 14,
				score,
				COLOR.passage,
				"middle",
			),
		);
		timeline.show(tag, time + 1200, 400, 6);
		timeline.to(beam, { opacity: [1, 0.25] }, time + 2200, 500);
	}

	time += 2800;
	timeline.step(
		time,
		"Walk one hop along the links",
		`The graph store returns every concept linked to a seed concept. Their chunks join with a decayed score: best seed × neighbor_score_decay per hop, so 0.86 × 0.5 = ${NEIGHBOR_SCORE.toFixed(2)}.`,
	);
	const formula = hidden(group(overlay, 936, 34));
	label(
		formula,
		0,
		0,
		`0.86 × 0.5¹ = ${NEIGHBOR_SCORE.toFixed(2)}`,
		"diagram-mono",
		{
			"text-anchor": "end",
			style: `fill:${COLOR.question}`,
		},
	);
	timeline.show(formula, time + 200, 400);
	const neighbours: ConceptId[] = [
		"fiscal",
		"valencia",
		"parental",
		"benefits",
	];
	neighbours.forEach((id, index) => {
		const edge = edgeOf.get(`pto-${id}`);
		const at = time + 300 + index * 280;
		if (edge) {
			timeline.to(
				edge,
				{ stroke: [COLOR.strongBorder, COLOR.question] },
				at,
				300,
			);
			for (const delay of [0, 200])
				packet(timeline, packets, edge, at + delay, COLOR.question, 700, 3.4);
		}
		const entry = circles.get(id);
		const concept = CONCEPTS[id];
		if (entry) {
			timeline.to(
				entry.circle,
				{
					fill: [COLOR.nested, COLOR.questionTint],
					stroke: [COLOR.strongBorder, COLOR.question],
				},
				at + 650,
				350,
			);
		}
		const tag = hidden(
			pill(
				overlay,
				concept.x,
				concept.y - concept.radius - 14,
				NEIGHBOR_SCORE.toFixed(2),
				COLOR.question,
				"middle",
			),
		);
		timeline.show(tag, at + 750, 350, 6);
	});
	const supersedes = edgeOf.get("pto-pto2024");
	if (supersedes)
		timeline.to(
			supersedes,
			{ stroke: [COLOR.strongBorder, COLOR.passage] },
			time + 300,
			300,
		);

	time += 2600;
	timeline.step(
		time,
		"The walk stops at max_hops",
		"max_hops = 1, so concepts two links away (the glossary, support hours, remote work) are never visited, even though the graph could reach them.",
	);
	timeline.to(
		boundary,
		{ opacity: [0, 1], scale: [1.08, 1] },
		time,
		700,
		"out",
	);
	UNVISITED.forEach((id, index) => {
		const entry = circles.get(id);
		if (!entry) return;
		const at = time + 500 + index * 120;
		timeline.to(
			entry.circle,
			{ stroke: [COLOR.strongBorder, COLOR.dropped] },
			at,
			200,
		);
		timeline.to(
			entry.circle,
			{ stroke: [COLOR.dropped, COLOR.strongBorder] },
			at + 600,
			400,
		);
	});

	time += 2400;
	timeline.step(
		time,
		"Seeds first, neighbours fill the rest",
		"Neighbours always score below the seeds, so they only enter when top_k leaves room. Here the last two neighbours tie at 0.43 and fall below the cut.",
	);
	const strip = group(root, 20, 392);
	const chipWidth = 122;
	RANKING.forEach((entry, index) => {
		const x = index * (chipWidth + 6) + (index >= TOP_K ? 14 : 0);
		const chip = hidden(group(strip, x, 0));
		box(chip, 0, 0, chipWidth, 46, 8, {
			class: "diagram-row",
			style: `stroke:${entry.kind === "seed" ? COLOR.passage : COLOR.question}`,
		});
		label(chip, 10, 18, entry.title, "diagram-label-sm");
		label(
			chip,
			10,
			36,
			`${entry.kind === "seed" ? "seed" : "1 hop"} · ${entry.score.toFixed(2)}`,
			"diagram-mono-sm",
		);
		timeline.to(
			chip,
			{ opacity: [0, index >= TOP_K ? 0.4 : 1], y: [10, 0] },
			time + 200 + index * 160,
			400,
			"out",
		);
	});
	const cut = hidden(group(strip, TOP_K * (chipWidth + 6) + 4, -6));
	svg("line", { x1: 0, y1: 0, x2: 0, y2: 58, class: "diagram-cut" }, cut);
	label(cut, 0, -6, "TOP_K = 5", "diagram-kind", {
		"text-anchor": "middle",
		style: `fill:${COLOR.answer}`,
	});
	timeline.show(cut, time + 1500, 400);

	timeline.step(
		time + 2600,
		"What to remember",
		"A knowledge graph adds what the author linked, not what the search matched. The fiscal calendar arrives through a link even though it shares no words with the question.",
	);
};
