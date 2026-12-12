import { wrapWords } from "@/shared/lib/explainer-text";
import {
	activate,
	box,
	COLOR,
	curve,
	type ExplainerScene,
	group,
	hidden,
	label,
	packet,
	pill,
	stageNode,
	strokePath,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	EXPANSION_SAMPLE,
	expandedQueryOf,
} from "../model/enrichment-explainer-sample";

const LANE_Y = 120;
const QUERY_X = 60;
const MODEL_X = 330;
const TERMS_LEFT = 520;
const TERMS_TOP = 70;
const TERM_PITCH = 40;
const SEARCH_LEFT = 60;
const SEARCH_TOP = 270;
const SEARCH_LINE_CHARACTERS = 40;
const SEARCH_LINE_HEIGHT = 22;
const CHARACTERS_PER_SECOND = 45;
const RESULTS_LEFT = 560;
const RESULT_WIDTH = 360;
const RESULT_PITCH = 44;

export const expansionScene: ExplainerScene = (root, timeline) => {
	label(root, 24, 30, "EXPAND WITH RELATED TERMS", "diagram-caption");
	const query = hidden(
		pill(root, QUERY_X, LANE_Y, EXPANSION_SAMPLE.query, COLOR.question),
	);
	const model = stageNode(root, {
		x: MODEL_X,
		y: LANE_Y,
		width: 170,
		height: 60,
		kind: "model",
		title: "Enrichment model",
		detail: "related terms",
		callsModel: true,
	});
	const lane = strokePath(
		root,
		curve(QUERY_X + 120, LANE_Y, MODEL_X - 85, LANE_Y),
		"diagram-edge-question",
	);

	timeline.step(
		0,
		"A short query",
		"A short query matches only documents that use the same words. A policy may say maternity leave instead.",
	);
	timeline.show(query, 100, 400);
	let time = 1500;
	timeline.step(
		time,
		"The model writes related terms",
		"One model call writes synonyms and the formal names of the words in each query.",
	);
	timeline.to(lane, { draw: [0, 1] }, time - 400, 500, "out");
	packet(timeline, root, lane, time - 300, COLOR.question);
	activate(timeline, model, time);
	EXPANSION_SAMPLE.terms.forEach((term, index) => {
		const termY = TERMS_TOP + index * TERM_PITCH;
		const branch = strokePath(
			root,
			curve(MODEL_X + 85, LANE_Y, TERMS_LEFT, termY),
			"diagram-edge-question",
		);
		const termPill = hidden(
			pill(root, TERMS_LEFT, termY, term, COLOR.question),
		);
		const at = time + 500 + index * 300;
		timeline.to(branch, { draw: [0, 1] }, at, 400, "out");
		timeline.show(termPill, at + 250, 350);
	});

	time += 2300;
	timeline.step(
		time,
		"The terms join the query",
		"The terms and the query become one search text. It is still one search, not one per term.",
	);
	const search = hidden(group(root, SEARCH_LEFT, SEARCH_TOP));
	box(search, -20, -30, 460, 130, 12, { class: "diagram-panel" });
	label(search, 0, -8, "ONE SEARCH TEXT", "diagram-kind", {
		style: `fill:${COLOR.passage}`,
	});
	timeline.show(search, time - 100, 300);
	let typingAt = time;
	wrapWords(
		expandedQueryOf(EXPANSION_SAMPLE.query, EXPANSION_SAMPLE.terms),
		SEARCH_LINE_CHARACTERS,
	).forEach((line, index) => {
		const text = svg(
			"text",
			{ x: 0, y: 18 + index * SEARCH_LINE_HEIGHT, class: "diagram-mono" },
			search,
		);
		const duration = (line.length / CHARACTERS_PER_SECOND) * 1000;
		timeline.to(text, { type: [0, 1] }, typingAt, duration, "linear", {
			full: line,
		});
		typingAt += duration;
	});

	time = typingAt + 800;
	timeline.step(
		time,
		"Passages that use the formal words",
		"The search now finds the maternity and family leave documents that the short query missed.",
	);
	EXPANSION_SAMPLE.passages.forEach((passage, index) => {
		const rowY = SEARCH_TOP - 20 + index * RESULT_PITCH;
		const connector = strokePath(
			root,
			curve(SEARCH_LEFT + 440, SEARCH_TOP + 30, RESULTS_LEFT, rowY + 16),
			"diagram-edge-passage",
		);
		const row = hidden(group(root, RESULTS_LEFT, rowY));
		box(row, 0, 0, RESULT_WIDTH, 32, 7, { class: "diagram-row" });
		label(row, 14, 20, passage, "diagram-body");
		const at = time + index * 350;
		timeline.to(connector, { draw: [0, 1] }, at, 400, "out");
		timeline.show(row, at + 200, 400);
	});

	timeline.step(
		time + EXPANSION_SAMPLE.passages.length * 350 + 2200,
		"What to remember",
		"Expansion helps short keyword questions and word-matching search such as BM25. Broad terms can pull in passages about nearby topics.",
	);
};
