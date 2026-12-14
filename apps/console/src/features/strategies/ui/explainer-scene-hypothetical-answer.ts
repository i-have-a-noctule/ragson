import { wrapWords } from "@/shared/lib/explainer-text";
import {
	box,
	COLOR,
	type ExplainerScene,
	type ExplainerTimeline,
	group,
	hidden,
	label,
	strokePath,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	distanceBetween,
	HYPOTHETICAL_ANSWER_SAMPLE,
	type MapPoint,
} from "../model/enrichment-explainer-sample";

const MAP_LEFT = 20;
const MAP_TOP = 20;
const MAP_WIDTH = 580;
const MAP_HEIGHT = 420;
const GRID_SPACING = 40;
const ANSWER_LEFT = 640;
const ANSWER_TOP = 90;
const ANSWER_LINE_CHARACTERS = 34;
const ANSWER_LINE_HEIGHT = 20;
const CHARACTERS_PER_SECOND = 70;
// The map is a 2D picture of the embedding space, so a distance in pixels reads as a similarity.
const PIXELS_PER_DISTANCE_UNIT = 400;

function drawMap(root: SVGSVGElement) {
	const map = group(root);
	box(map, MAP_LEFT, MAP_TOP, MAP_WIDTH, MAP_HEIGHT, 12, {
		class: "diagram-panel",
	});
	for (
		let x = MAP_LEFT + GRID_SPACING;
		x < MAP_LEFT + MAP_WIDTH;
		x += GRID_SPACING
	)
		svg(
			"line",
			{
				x1: x,
				y1: MAP_TOP + 1,
				x2: x,
				y2: MAP_TOP + MAP_HEIGHT - 1,
				class: "diagram-grid",
			},
			map,
		);
	for (
		let y = MAP_TOP + GRID_SPACING;
		y < MAP_TOP + MAP_HEIGHT;
		y += GRID_SPACING
	)
		svg(
			"line",
			{
				x1: MAP_LEFT + 1,
				y1: y,
				x2: MAP_LEFT + MAP_WIDTH - 1,
				y2: y,
				class: "diagram-grid",
			},
			map,
		);
	label(map, 36, 428, "EMBEDDING SPACE · 2D PROJECTION", "diagram-caption");
}

function point(parent: Element, mapPoint: MapPoint, color: string) {
	const node = group(parent, mapPoint.x, mapPoint.y);
	svg("circle", { r: 5, fill: color }, node);
	label(node, 10, 4, mapPoint.label, "diagram-mono-sm");
	return node;
}

function distanceLine(
	timeline: ExplainerTimeline,
	parent: Element,
	from: MapPoint,
	to: MapPoint,
	color: string,
	at: number,
) {
	const line = strokePath(
		parent,
		`M${from.x} ${from.y} L${to.x} ${to.y}`,
		color === COLOR.question ? "diagram-edge-question" : "diagram-edge-answer",
	);
	const distance = hidden(
		label(
			parent,
			(from.x + to.x) / 2 + 8,
			(from.y + to.y) / 2 - 6,
			`distance ${(distanceBetween(from, to) / PIXELS_PER_DISTANCE_UNIT).toFixed(2)}`,
			"diagram-mono-sm",
			{ style: `fill:${color}` },
		),
	);
	timeline.to(line, { draw: [0, 1] }, at, 600, "out");
	timeline.show(distance, at + 400, 400);
}

export const hypotheticalAnswerScene: ExplainerScene = (root, timeline) => {
	const { passage, questionPoint, answerPoint, others } =
		HYPOTHETICAL_ANSWER_SAMPLE;
	drawMap(root);
	const points = group(root);
	for (const other of others) point(points, other, COLOR.body);
	point(points, passage, COLOR.passage);

	timeline.step(
		0,
		"Passages in the embedding space",
		"Each passage sits where its meaning puts it. The carryover rules hold the answer.",
	);
	let time = 1400;
	timeline.step(
		time,
		"The question lands far away",
		"A question is short and asks; a passage is long and states. Their embeddings can sit far apart.",
	);
	const question = hidden(point(points, questionPoint, COLOR.question));
	timeline.show(question, time, 400);
	distanceLine(
		timeline,
		points,
		questionPoint,
		passage,
		COLOR.question,
		time + 500,
	);

	time += 1800;
	timeline.step(
		time,
		"The model writes a short answer",
		"One model call writes the passage a document would hold, without inventing numbers or names.",
	);
	const answer = hidden(group(root, ANSWER_LEFT, ANSWER_TOP));
	label(answer, 0, 0, "HYPOTHETICAL ANSWER", "diagram-kind", {
		style: `fill:${COLOR.answer}`,
	});
	timeline.show(answer, time - 100, 300);
	let typingAt = time;
	wrapWords(HYPOTHETICAL_ANSWER_SAMPLE.answer, ANSWER_LINE_CHARACTERS).forEach(
		(line, index) => {
			const text = svg(
				"text",
				{ x: 0, y: 26 + index * ANSWER_LINE_HEIGHT, class: "diagram-answer" },
				answer,
			);
			const duration = (line.length / CHARACTERS_PER_SECOND) * 1000;
			timeline.to(text, { type: [0, 1] }, typingAt, duration, "linear", {
				full: line,
			});
			typingAt += duration;
		},
	);

	time = typingAt + 800;
	timeline.step(
		time,
		"The answer lands near the passage",
		"The search embeds the answer, which reads like the documents, so it lands next to the passage that holds the real answer.",
	);
	const hypothetical = hidden(point(points, answerPoint, COLOR.answer));
	timeline.show(hypothetical, time, 400);
	distanceLine(
		timeline,
		points,
		answerPoint,
		passage,
		COLOR.answer,
		time + 500,
	);

	timeline.step(
		time + 2600,
		"What to remember",
		"A hypothetical answer helps vector search when questions and documents are worded differently. An invented detail in it can steer the search.",
	);
};
