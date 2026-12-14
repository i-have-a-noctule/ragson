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
	questionCard,
	stageNode,
	strokePath,
} from "@/shared/ui/explainer/explainer-drawing";
import { DECOMPOSITION_SAMPLE } from "../model/enrichment-explainer-sample";

const QUESTION_X = 100;
const CENTER_Y = 230;
const MODEL_X = 290;
const SUB_LEFT = 390;
const SUB_WIDTH = 220;
const SUB_HEIGHT = 48;
const SUB_CENTERS = [120, 340];
const RESULTS_LEFT = 635;
const RESULT_WIDTH = 135;
const RESULT_HEIGHT = 24;
const RESULT_PITCH = 30;
const FUSED_LEFT = 800;
const FUSED_WIDTH = 140;
const FUSED_TOP = 140;
const FUSED_PITCH = 36;
const SUB_LINE_CHARACTERS = 32;

export const decompositionScene: ExplainerScene = (root, timeline) => {
	label(root, 24, 30, "DECOMPOSE INTO SUB-QUESTIONS", "diagram-caption");
	questionCard(root, QUESTION_X, CENTER_Y, DECOMPOSITION_SAMPLE.question);
	const model = stageNode(root, {
		x: MODEL_X,
		y: CENTER_Y,
		width: 140,
		height: 60,
		kind: "model",
		title: "Enrichment model",
		detail: "split",
		callsModel: true,
	});
	const lane = strokePath(
		root,
		curve(QUESTION_X + 75, CENTER_Y, MODEL_X - 70, CENTER_Y),
		"diagram-edge-question",
	);

	timeline.step(
		0,
		"A question that asks two things",
		"One search for the whole question finds passages about one part and misses the other.",
	);
	let time = 1500;
	timeline.step(
		time,
		"Split it",
		"One model call splits the question into sub-questions that each stand alone.",
	);
	timeline.to(lane, { draw: [0, 1] }, time - 400, 500, "out");
	packet(timeline, root, lane, time - 300, COLOR.question);
	activate(timeline, model, time);
	const subQuestions = DECOMPOSITION_SAMPLE.subQuestions.map((entry, index) => {
		const centerY = SUB_CENTERS[index] ?? CENTER_Y;
		const beam = strokePath(
			root,
			curve(MODEL_X + 70, CENTER_Y, SUB_LEFT, centerY),
			"diagram-edge-question",
		);
		const card = hidden(group(root, SUB_LEFT, centerY - SUB_HEIGHT / 2));
		box(card, 0, 0, SUB_WIDTH, SUB_HEIGHT, 8, {
			fill: COLOR.questionTint,
		});
		wrapWords(entry.text, SUB_LINE_CHARACTERS)
			.slice(0, 2)
			.forEach((line, lineIndex) => {
				label(card, 12, 20 + lineIndex * 15, line, "diagram-question");
			});
		const at = time + 500 + index * 300;
		timeline.to(beam, { draw: [0, 1] }, at, 500, "out");
		timeline.show(card, at + 300, 400, 6);
		return { entry, centerY };
	});

	time += 2200;
	timeline.step(
		time,
		"One search per sub-question",
		"Each sub-question is searched on its own, with the same number of passages as the whole question would get.",
	);
	const resultRows = new Map<string, { y: number }[]>();
	subQuestions.forEach(({ entry, centerY }, index) => {
		const top = centerY - (entry.passages.length * RESULT_PITCH) / 2;
		entry.passages.forEach((passage, passageIndex) => {
			const rowY = top + passageIndex * RESULT_PITCH;
			const row = hidden(group(root, RESULTS_LEFT, rowY));
			box(row, 0, 0, RESULT_WIDTH, RESULT_HEIGHT, 6, { class: "diagram-row" });
			label(row, 10, 16, passage, "diagram-body");
			timeline.show(row, time + index * 500 + passageIndex * 150, 350);
			const rows = resultRows.get(passage) ?? [];
			rows.push({ y: rowY + RESULT_HEIGHT / 2 });
			resultRows.set(passage, rows);
		});
	});

	time += 2000;
	timeline.step(
		time,
		"Fuse the lists",
		"Reciprocal rank fusion joins the lists. A passage that both searches found, like the travel policy, rises to the top.",
	);
	label(root, FUSED_LEFT, FUSED_TOP - 16, "FUSED", "diagram-kind", {
		style: `fill:${COLOR.passage}`,
	});
	DECOMPOSITION_SAMPLE.fused.forEach((passage, index) => {
		const rowY = FUSED_TOP + index * FUSED_PITCH;
		const at = time + index * 300;
		for (const source of resultRows.get(passage) ?? []) {
			const connector = strokePath(
				root,
				curve(RESULTS_LEFT + RESULT_WIDTH, source.y, FUSED_LEFT, rowY + 14),
				"diagram-edge-passage",
			);
			timeline.to(connector, { draw: [0, 1] }, at, 400, "out");
			timeline.to(connector, { opacity: [1, 0.2] }, at + 800, 400);
		}
		const row = hidden(group(root, FUSED_LEFT, rowY));
		box(row, 0, 0, FUSED_WIDTH, 28, 7, { class: "diagram-row" });
		label(row, 10, 18, `${index + 1}`, "diagram-score", {
			style: `fill:${COLOR.subtle}`,
		});
		label(row, 26, 18, passage, "diagram-body");
		timeline.show(row, at + 200, 400);
	});

	timeline.step(
		time + DECOMPOSITION_SAMPLE.fused.length * 300 + 2000,
		"What to remember",
		"Decomposition finds the passages for every part of a question. Each sub-question adds a search, and a simple question gains nothing.",
	);
};
