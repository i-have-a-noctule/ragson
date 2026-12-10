import { formatPercent, formatScore } from "@/shared/lib/format";
import {
	box,
	COLOR,
	type ExplainerScene,
	type ExplainerTimeline,
	group,
	hidden,
	label,
	strokePath,
} from "@/shared/ui/explainer/explainer-drawing";
import { formatMetricValue } from "../model/metric-displays";
import {
	longestCommonSequence,
	SAMPLE_ANSWER,
	SAMPLE_EXPECTED_ANSWER,
	SAMPLE_ROUGE,
	wordTokensOf,
} from "../model/metric-explainer-sample";
import { scoreReadout } from "./metric-scene-parts";

const TOPIC = "rouge_l_f1";
const ROW_LEFT = 24;
const ANSWER_ROW_Y = 96;
const EXPECTED_ROW_Y = 236;
const WORD_HEIGHT = 28;
const WORD_GAP = 6;
const WORD_PADDING = 16;
const WORD_CHARACTER_WIDTH = 7.4;
const TALLY_LEFT = 24;
const TALLY_Y = 320;
const TALLY_PITCH = 22;
const MATCH_STEP_AT = 2200;
const PRECISION_STEP_AT = 5200;
const RECALL_STEP_AT = 7000;
const F1_STEP_AT = 8800;
const MATCH_BEAT_MS = 320;
const RESTING_OPACITY = 0.45;

interface WordNode {
	node: SVGGElement;
	frame: SVGRectElement;
	centerX: number;
}

function drawWordRow(
	timeline: ExplainerTimeline,
	parent: Element,
	words: readonly string[],
	y: number,
	at: number,
): WordNode[] {
	let left = ROW_LEFT;
	return words.map((word, index) => {
		const width = word.length * WORD_CHARACTER_WIDTH + WORD_PADDING;
		const node = hidden(group(parent, left, y));
		const frame = box(node, 0, 0, width, WORD_HEIGHT, 6, {
			class: "diagram-row",
			stroke: COLOR.restingStroke,
			"stroke-width": 1,
		});
		label(node, width / 2, 18, word, "diagram-mono", {
			"text-anchor": "middle",
			style: `fill:${COLOR.body}`,
		});
		timeline.show(node, at + index * 80, 350, 6);
		const centerX = left + width / 2;
		left += width + WORD_GAP;
		return { node, frame, centerX };
	});
}

function verticalCurve(x1: number, y1: number, x2: number, y2: number) {
	const middleY = (y1 + y2) / 2;
	return `M${x1} ${y1} C${x1} ${middleY} ${x2} ${middleY} ${x2} ${y2}`;
}

function tallyLine(
	timeline: ExplainerTimeline,
	parent: Element,
	row: number,
	text: string,
	at: number,
) {
	const line = hidden(
		label(
			parent,
			TALLY_LEFT,
			TALLY_Y + row * TALLY_PITCH,
			text,
			"diagram-label",
		),
	);
	timeline.show(line, at, 400, 4);
}

export const rougeScene: ExplainerScene = (root, timeline) => {
	const answerWords = wordTokensOf(SAMPLE_ANSWER);
	const expectedWords = wordTokensOf(SAMPLE_EXPECTED_ANSWER);
	const sequence = longestCommonSequence(answerWords, expectedWords);
	const links = group(root);
	label(root, 24, 30, "WORD OVERLAP", "diagram-caption");
	label(root, 936, 30, "ROUGE-L", "diagram-caption", { "text-anchor": "end" });
	label(root, ROW_LEFT, ANSWER_ROW_Y - 12, "ANSWER", "diagram-kind", {
		style: `fill:${COLOR.answer}`,
	});
	label(
		root,
		ROW_LEFT,
		EXPECTED_ROW_Y - 12,
		"EXPECTED ANSWER",
		"diagram-kind",
		{
			style: `fill:${COLOR.subtle}`,
		},
	);

	timeline.step(
		0,
		"Two lists of words",
		`The answer has ${answerWords.length} words and the expected answer has ${expectedWords.length}. Case and punctuation do not count.`,
	);
	const answerRow = drawWordRow(timeline, root, answerWords, ANSWER_ROW_Y, 200);
	const expectedRow = drawWordRow(
		timeline,
		root,
		expectedWords,
		EXPECTED_ROW_Y,
		900,
	);

	timeline.step(
		MATCH_STEP_AT,
		"Find the longest common sequence",
		"Keep the longest list of words that both texts have in the same order. Words can be skipped, but the order cannot change.",
	);
	const matchedAnswer = new Set(sequence.answerPositions);
	const matchedExpected = new Set(sequence.expectedPositions);
	for (const [index, word] of answerRow.entries()) {
		if (!matchedAnswer.has(index))
			timeline.to(
				word.node,
				{ opacity: [1, RESTING_OPACITY] },
				MATCH_STEP_AT,
				400,
			);
	}
	for (const [index, word] of expectedRow.entries()) {
		if (!matchedExpected.has(index))
			timeline.to(
				word.node,
				{ opacity: [1, RESTING_OPACITY] },
				MATCH_STEP_AT,
				400,
			);
	}
	sequence.answerPositions.forEach((answerPosition, matchIndex) => {
		const answerWord = answerRow[answerPosition];
		const expectedWord = expectedRow[sequence.expectedPositions[matchIndex]];
		const at = MATCH_STEP_AT + 500 + matchIndex * MATCH_BEAT_MS;
		const link = strokePath(
			links,
			verticalCurve(
				answerWord.centerX,
				ANSWER_ROW_Y + WORD_HEIGHT,
				expectedWord.centerX,
				EXPECTED_ROW_Y,
			),
			"diagram-edge-answer",
		);
		timeline.to(link, { draw: [0, 1] }, at, 400, "out");
		for (const word of [answerWord, expectedWord]) {
			timeline.to(
				word.frame,
				{ stroke: [COLOR.restingStroke, COLOR.answer] },
				at,
				300,
			);
		}
	});

	const { commonLength, precision, recall, f1 } = SAMPLE_ROUGE;
	timeline.step(
		PRECISION_STEP_AT,
		"Precision: how much of the answer is on target",
		`${commonLength} shared words out of the ${answerWords.length} words of the answer.`,
	);
	tallyLine(
		timeline,
		root,
		0,
		`precision = ${commonLength} ÷ ${answerWords.length} = ${formatPercent(precision)}`,
		PRECISION_STEP_AT,
	);
	timeline.step(
		RECALL_STEP_AT,
		"Recall: how much of the target is covered",
		`${commonLength} shared words out of the ${expectedWords.length} words of the expected answer.`,
	);
	tallyLine(
		timeline,
		root,
		1,
		`recall = ${commonLength} ÷ ${expectedWords.length} = ${formatPercent(recall)}`,
		RECALL_STEP_AT,
	);
	timeline.step(
		F1_STEP_AT,
		"F1 joins the two",
		"F1 is the harmonic mean of precision and recall. It stays near the lower of the two, so an answer cannot hide a weak side.",
	);
	scoreReadout(timeline, root, F1_STEP_AT, {
		formula: "F1 = 2 × precision × recall ÷ (precision + recall)",
		equation: `2 × ${formatScore(precision, 2)} × ${formatScore(recall, 2)} ÷ (${formatScore(precision, 2)} + ${formatScore(recall, 2)})`,
		score: f1,
		formatScore: (value) => formatMetricValue(TOPIC, value),
	});
	timeline.step(
		F1_STEP_AT + 2800,
		"What to remember",
		"ROUGE-L rewards the words of the expected answer in their order. It needs no model, but a right answer in other words scores low.",
	);
};
