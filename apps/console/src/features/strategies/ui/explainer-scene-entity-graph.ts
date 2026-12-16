import { clipText } from "@/shared/lib/explainer-text";
import {
	box,
	COLOR,
	curve,
	type ExplainerScene,
	group,
	hidden,
	label,
	packet,
	pill,
	strokePath,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	type PassageId,
	SAMPLE_PASSAGES,
	SAMPLE_QUESTION,
} from "../model/explainer-sample";

// Mirrors the entity graph defaults in ragson_sdk/retrieval/schemas.py (damping 0.5).
const DAMPING = 0.5;
const FACT_WIDTH = 250;
const FACT_HEIGHT = 44;
const PASSAGE_WIDTH = 190;

type EntityId = "carryover" | "deadline" | "fiscalYear" | "budget";

interface SampleFact {
	text: string;
	score: string;
	ends: readonly EntityId[];
}

const FACTS: readonly SampleFact[] = [
	{
		text: "Vacation carryover · limit · 5 days",
		score: "0.82",
		ends: ["carryover"],
	},
	{
		text: "Vacation carryover · ends on · 31 March",
		score: "0.79",
		ends: ["carryover", "deadline"],
	},
	{
		text: "Learning budget · does not carry over",
		score: "0.64",
		ends: ["budget"],
	},
];
const DROPPED_FACT = 2;

const ENTITIES: Record<EntityId, { x: number; y: number; title: string }> = {
	carryover: { x: 430, y: 140, title: "Vacation carryover" },
	deadline: { x: 560, y: 225, title: "31 March" },
	fiscalYear: { x: 445, y: 305, title: "Fiscal year" },
	budget: { x: 330, y: 330, title: "Learning budget" },
};
const ENTITY_IDS: readonly EntityId[] = [
	"carryover",
	"deadline",
	"fiscalYear",
	"budget",
];
const FACT_EDGES: readonly [EntityId, EntityId][] = [
	["carryover", "deadline"],
	["fiscalYear", "deadline"],
];

const PASSAGES: readonly {
	id: PassageId;
	y: number;
	entity: EntityId;
	share: string;
	isReached: boolean;
}[] = [
	{
		id: "carryover",
		y: 110,
		entity: "carryover",
		share: "1.00",
		isReached: true,
	},
	{
		id: "fiscalCalendar",
		y: 205,
		entity: "deadline",
		share: "0.46",
		isReached: true,
	},
	{ id: "benefits", y: 300, entity: "budget", share: "0.02", isReached: false },
];
const PASSAGE_X = 740;

export const entityGraphScene: ExplainerScene = (root, timeline) => {
	const edges = group(root);
	const packets = group(root);
	const nodes = group(root);
	const overlay = group(root);

	const circles = new Map<EntityId, SVGCircleElement>();
	for (const [index, id] of ENTITY_IDS.entries()) {
		const entity = ENTITIES[id];
		const node = hidden(group(nodes, entity.x, entity.y));
		circles.set(
			id,
			svg(
				"circle",
				{ r: 20, fill: COLOR.nested, stroke: COLOR.strongBorder },
				node,
			),
		);
		label(node, 0, 36, entity.title, "diagram-mono-sm", {
			"text-anchor": "middle",
		});
		timeline.to(
			node,
			{ opacity: [0, 1], scale: [0.6, 1] },
			200 + index * 120,
			500,
			"out",
		);
	}
	const factEdges = FACT_EDGES.map(([from, to], index) => {
		const edge = strokePath(
			edges,
			curve(ENTITIES[from].x, ENTITIES[from].y, ENTITIES[to].x, ENTITIES[to].y),
			"diagram-edge",
		);
		timeline.to(edge, { draw: [0, 1] }, 600 + index * 150, 600, "out");
		return edge;
	});
	const passageEdges = PASSAGES.map((passage, index) => {
		const entity = ENTITIES[passage.entity];
		const edge = strokePath(
			edges,
			curve(entity.x, entity.y, PASSAGE_X, passage.y + FACT_HEIGHT / 2),
			"diagram-edge",
		);
		timeline.to(edge, { draw: [0, 1] }, 800 + index * 150, 600, "out");
		return edge;
	});
	const frames = PASSAGES.map((passage, index) => {
		const card = hidden(group(nodes, PASSAGE_X, passage.y));
		const frame = box(card, 0, 0, PASSAGE_WIDTH, FACT_HEIGHT, 8, {
			class: "diagram-row",
			stroke: COLOR.restingStroke,
		});
		const sample = SAMPLE_PASSAGES[passage.id];
		label(card, 12, 18, sample.shortLabel, "diagram-label-sm");
		label(card, 12, 34, clipText(sample.text, 27), "diagram-mono-sm");
		timeline.show(card, 900 + index * 150, 400);
		return frame;
	});
	timeline.step(
		0,
		"Two documents that name the same thing are connected",
		"A model or your agent read every chunk once and wrote its facts. The names become nodes, the facts join them, and each passage joins the names that it holds. The PTO policy and the fiscal calendar meet at 31 March, with no link between the two files.",
	);

	let time = 2200;
	timeline.step(
		time,
		"The question finds facts, not passages",
		"The search compares the question with the facts of the graph and takes the nearest ones (linked_fact_count).",
	);
	const question = hidden(group(overlay, 24, 24));
	box(question, 0, 0, FACT_WIDTH, 46, 10, {
		fill: COLOR.questionTint,
		stroke: COLOR.question,
	});
	label(question, 12, 18, "QUESTION", "diagram-kind", {
		style: `fill:${COLOR.question}`,
	});
	label(question, 12, 35, clipText(SAMPLE_QUESTION, 40), "diagram-question");
	timeline.show(question, time, 400);
	const factFrames = FACTS.map((fact, index) => {
		const row = hidden(group(overlay, 24, 100 + index * (FACT_HEIGHT + 10)));
		const frame = box(row, 0, 0, FACT_WIDTH, FACT_HEIGHT, 8, {
			class: "diagram-row",
			stroke: COLOR.restingStroke,
		});
		label(row, 12, 18, fact.text, "diagram-label-sm");
		label(row, 12, 34, `fact · ${fact.score}`, "diagram-mono-sm");
		timeline.show(row, time + 400 + index * 250, 400, 8);
		return { row, frame };
	});

	time += 2400;
	timeline.step(
		time,
		"The fact filter drops what does not help",
		"One model call reads the facts. The learning budget shares the words carry over, but it is about another subject, so it goes. When no fact stays, the passages come from the vector search.",
	);
	factFrames.forEach(({ row, frame }, index) => {
		const isDropped = index === DROPPED_FACT;
		timeline.to(
			frame,
			{
				stroke: [
					COLOR.restingStroke,
					isDropped ? COLOR.dropped : COLOR.question,
				],
			},
			time + 300 + index * 200,
			300,
		);
		if (isDropped) timeline.to(row, { opacity: [1, 0.35] }, time + 1100, 400);
	});

	time += 2200;
	timeline.step(
		time,
		"The walk starts at the names of the kept facts",
		`Personalized PageRank follows the edges and restarts at the start names. damping = ${DAMPING}, so half of each step goes back to the start and the walk stays near the question.`,
	);
	FACTS.forEach((fact, index) => {
		if (index === DROPPED_FACT) return;
		for (const end of fact.ends) {
			const entity = ENTITIES[end];
			const beam = strokePath(
				edges,
				curve(
					24 + FACT_WIDTH,
					100 + index * (FACT_HEIGHT + 10) + FACT_HEIGHT / 2,
					entity.x - 20,
					entity.y,
				),
				"diagram-edge-question",
			);
			timeline.to(beam, { draw: [0, 1] }, time + 200, 600, "out");
			packet(timeline, packets, beam, time + 300, COLOR.question, 700, 4);
			const circle = circles.get(end);
			if (circle)
				timeline.to(
					circle,
					{
						fill: [COLOR.nested, COLOR.questionTint],
						stroke: [COLOR.strongBorder, COLOR.question],
					},
					time + 900,
					400,
				);
		}
	});
	for (const [index, edge] of factEdges.entries())
		packet(
			timeline,
			packets,
			edge,
			time + 1300 + index * 200,
			COLOR.passage,
			700,
			3.4,
		);

	time += 2600;
	timeline.step(
		time,
		"The passages that the walk reaches win",
		"Each passage gets its share of the walk, scaled so the best one is 1. The fiscal calendar ranks second through 31 March, even though it does not mention vacation.",
	);
	PASSAGES.forEach((passage, index) => {
		const at = time + 200 + index * 300;
		if (passage.isReached)
			packet(timeline, packets, passageEdges[index], at, COLOR.passage, 700, 4);
		timeline.to(
			frames[index],
			{
				stroke: [
					COLOR.restingStroke,
					passage.isReached ? COLOR.passage : COLOR.strongBorder,
				],
			},
			at + 700,
			300,
		);
		const tag = hidden(
			pill(
				overlay,
				PASSAGE_X + PASSAGE_WIDTH,
				passage.y - 8,
				passage.share,
				passage.isReached ? COLOR.passage : COLOR.subtle,
				"end",
			),
		);
		timeline.show(tag, at + 800, 350, 6);
	});

	timeline.step(
		time + 2400,
		"What to remember",
		"An entity graph joins documents that talk about the same name, also when nobody linked them. It costs an extraction once for each chunk, and each index needs its own graph.",
	);
};
