import {
	activate,
	box,
	COLOR,
	curve,
	cutLine,
	type ExplainerScene,
	group,
	hidden,
	label,
	packet,
	questionCard,
	stageNode,
	strokePath,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	ROUTING_SAMPLE,
	routedFolders,
} from "../model/enrichment-explainer-sample";

const QUESTION_X = 110;
const LANE_Y = 150;
const MODEL_X = 330;
const ROWS_LEFT = 480;
const ROWS_TOP = 60;
const ROW_PITCH = 56;
const ROW_WIDTH = 440;
const ROW_HEIGHT = 40;
const BAR_LEFT = 150;
const BAR_WIDTH = 220;
const ROW_DELAY = 350;

export const routingScene: ExplainerScene = (root, timeline) => {
	const kept = routedFolders(
		ROUTING_SAMPLE.folders,
		ROUTING_SAMPLE.minimumProbability,
		ROUTING_SAMPLE.maximumFolders,
	);
	label(root, 24, 30, "ROUTE TO ROOT FOLDERS", "diagram-caption");
	questionCard(root, QUESTION_X, LANE_Y, ROUTING_SAMPLE.question);
	const decision = stageNode(root, {
		x: MODEL_X,
		y: LANE_Y,
		width: 170,
		height: 60,
		kind: "scoring",
		title: "Decision model",
		detail: "one question per folder",
	});
	const lane = strokePath(
		root,
		curve(QUESTION_X + 75, LANE_Y, MODEL_X - 85, LANE_Y),
		"diagram-edge-question",
	);

	timeline.step(
		0,
		"The question",
		"Routing reads the question as the user wrote it, before any other technique changes it.",
	);
	let time = 1400;
	timeline.step(
		time,
		"The decision model reads it",
		"For every root folder of the knowledge base, the experiment's decision model says how likely the answer is to be in it.",
	);
	timeline.to(lane, { draw: [0, 1] }, time - 400, 500, "out");
	packet(timeline, root, lane, time - 300, COLOR.question);
	activate(timeline, decision, time);

	time += 1200;
	timeline.step(
		time,
		"One probability per folder",
		"Each folder gets its own probability between 0 and 1.",
	);
	const rows = ROUTING_SAMPLE.folders.map((entry, index) => {
		const rowY = ROWS_TOP + index * ROW_PITCH;
		const at = time + index * ROW_DELAY;
		const row = hidden(group(root, ROWS_LEFT, rowY));
		box(row, 0, 0, ROW_WIDTH, ROW_HEIGHT, 8, { class: "diagram-row" });
		label(row, 16, 25, `${entry.folder}/`, "diagram-mono");
		box(row, BAR_LEFT, 17, BAR_WIDTH, 6, 3, { class: "diagram-track" });
		const bar = box(row, BAR_LEFT, 17, 0, 6, 3, { fill: COLOR.body });
		const score = label(row, ROW_WIDTH - 16, 25, "", "diagram-score", {
			"text-anchor": "end",
		});
		const connector = strokePath(
			root,
			curve(MODEL_X + 85, LANE_Y, ROWS_LEFT, rowY + ROW_HEIGHT / 2),
			"diagram-edge-question",
		);
		timeline.to(connector, { draw: [0, 1] }, at, 400, "out");
		timeline.to(connector, { opacity: [1, 0.25] }, at + 700, 400);
		timeline.show(row, at + 100, 400);
		timeline.to(
			bar,
			{ width: [0, entry.probability * BAR_WIDTH] },
			at + 250,
			700,
			"out",
		);
		timeline.to(
			score,
			{ count: [0, entry.probability] },
			at + 250,
			700,
			"out",
			{
				format: (value) => value.toFixed(2),
			},
		);
		return { row, bar, isKept: kept.includes(entry.folder) };
	});

	time += ROUTING_SAMPLE.folders.length * ROW_DELAY + 900;
	timeline.step(
		time,
		"Keep the likeliest folders",
		`Folders at or above ${ROUTING_SAMPLE.minimumProbability} are kept, up to ${ROUTING_SAMPLE.maximumFolders}. The search then runs only on chunks in ${kept.join(" and ")}.`,
	);
	cutLine(
		timeline,
		root,
		ROWS_LEFT,
		ROWS_LEFT + ROW_WIDTH,
		ROWS_TOP + kept.length * ROW_PITCH - 8,
		`MIN ${ROUTING_SAMPLE.minimumProbability}`,
		time,
	);
	for (const { row, bar, isKept } of rows) {
		if (isKept)
			timeline.to(bar, { fill: [COLOR.body, COLOR.question] }, time + 500, 400);
		else timeline.to(row, { opacity: [1, 0.3] }, time + 600, 500);
	}

	timeline.step(
		time + 2600,
		"What to remember",
		"Routing narrows the search to the folders the question needs. When no folder passes, or the routed search finds nothing, the whole index is searched.",
	);
};
