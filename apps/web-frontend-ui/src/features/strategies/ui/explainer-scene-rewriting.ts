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
	questionCard,
	stageNode,
	strokePath,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import { REWRITING_SAMPLE } from "../model/enrichment-explainer-sample";

const QUESTION_X = 110;
const LANE_Y = 130;
const MODEL_X = 360;
const QUERY_LEFT = 520;
const QUERY_LINE_CHARACTERS = 30;
const QUERY_LINE_HEIGHT = 22;
const CHARACTERS_PER_SECOND = 40;
const ROUTES_Y = 330;

export const rewritingScene: ExplainerScene = (root, timeline) => {
	label(root, 24, 30, "REWRITE THE QUESTION", "diagram-caption");
	questionCard(root, QUESTION_X, LANE_Y, REWRITING_SAMPLE.question);
	const model = stageNode(root, {
		x: MODEL_X,
		y: LANE_Y,
		width: 170,
		height: 60,
		kind: "model",
		title: "Enrichment model",
		detail: "one rewrite",
		callsModel: true,
	});
	const lane = strokePath(
		root,
		curve(QUESTION_X + 75, LANE_Y, MODEL_X - 85, LANE_Y),
		"diagram-edge-question",
	);
	const output = strokePath(
		root,
		curve(MODEL_X + 85, LANE_Y, QUERY_LEFT - 12, LANE_Y),
		"diagram-edge-passage",
	);

	timeline.step(
		0,
		"The question as the user asked it",
		"Users ask in their own words, often vaguely. The documents use other words for the same thing.",
	);
	let time = 1500;
	timeline.step(
		time,
		"The enrichment model rewrites it",
		"One model call turns the question into a clear search query, in the same language, with every code and number kept.",
	);
	timeline.to(lane, { draw: [0, 1] }, time - 400, 500, "out");
	packet(timeline, root, lane, time - 300, COLOR.question);
	activate(timeline, model, time);

	time += 1300;
	timeline.step(
		time,
		"The search query",
		"The rewrite names the topic with the words a policy document would use.",
	);
	timeline.to(output, { draw: [0, 1] }, time - 300, 500, "out");
	const query = hidden(group(root, QUERY_LEFT, LANE_Y - 40));
	label(query, 0, 0, "SEARCH QUERY", "diagram-kind", {
		style: `fill:${COLOR.passage}`,
	});
	timeline.show(query, time - 100, 300);
	let typingAt = time;
	wrapWords(REWRITING_SAMPLE.rewrite, QUERY_LINE_CHARACTERS).forEach(
		(line, index) => {
			const text = svg(
				"text",
				{ x: 0, y: 26 + index * QUERY_LINE_HEIGHT, class: "diagram-label" },
				query,
			);
			const duration = (line.length / CHARACTERS_PER_SECOND) * 1000;
			timeline.to(text, { type: [0, 1] }, typingAt, duration, "linear", {
				full: line,
			});
			typingAt += duration;
		},
	);

	time = typingAt + 900;
	timeline.step(
		time,
		"Only the search changes",
		"The search uses the rewrite. Rerank, the answer and the judge still read the original question, so the scores stay comparable.",
	);
	const routes = hidden(group(root));
	box(routes, 40, ROUTES_Y - 34, 880, 76, 12, { class: "diagram-panel" });
	pill(routes, QUERY_LEFT, ROUTES_Y, "SEARCH", COLOR.passage);
	pill(
		routes,
		QUESTION_X - 70,
		ROUTES_Y,
		"RERANK · ANSWER · JUDGE",
		COLOR.question,
	);
	timeline.show(routes, time, 450, 8);
	const toSearch = strokePath(
		root,
		curve(QUERY_LEFT + 30, LANE_Y + 30, QUERY_LEFT + 30, ROUTES_Y - 10),
		"diagram-edge-passage",
	);
	const toAnswer = strokePath(
		root,
		curve(QUESTION_X, LANE_Y + 55, QUESTION_X, ROUTES_Y - 10),
		"diagram-edge-question",
	);
	timeline.to(toSearch, { draw: [0, 1] }, time + 300, 500, "out");
	timeline.to(toAnswer, { draw: [0, 1] }, time + 300, 500, "out");

	timeline.step(
		time + 2600,
		"What to remember",
		"Rewriting helps when questions are vague or chatty. It costs one model call per question, and a careless rewrite can drop a detail.",
	);
};
