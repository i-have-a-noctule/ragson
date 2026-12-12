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
	stageNode,
	strokePath,
} from "@/shared/ui/explainer/explainer-drawing";
import { formatMetricValue } from "../model/metric-displays";
import {
	type JudgeCriterion,
	SAMPLE_ANSWER,
	SAMPLE_EXPECTED_ANSWER,
	SAMPLE_JUDGE_PROBABILITIES,
	SAMPLE_METRIC_QUESTION,
} from "../model/metric-explainer-sample";
import { labelOfTopic, METRIC_EXPLAINERS } from "../model/metric-explainers";
import { captionOf, scoreReadout } from "./metric-scene-parts";

type JudgeInput = "question" | "expectedAnswer" | "passages" | "answer";

interface InputCard {
	title: string;
	color: string;
	text: string;
}

const SAMPLE_PASSAGES_TEXT =
	"[1] The meal allowance is 45 euros per day. [2] The allowance applies to trips of one night or more.";

const INPUT_CARDS: Record<JudgeInput, InputCard> = {
	question: {
		title: "QUESTION",
		color: COLOR.question,
		text: SAMPLE_METRIC_QUESTION,
	},
	expectedAnswer: {
		title: "EXPECTED ANSWER",
		color: COLOR.subtle,
		text: SAMPLE_EXPECTED_ANSWER,
	},
	passages: {
		title: "PASSAGES",
		color: COLOR.passage,
		text: SAMPLE_PASSAGES_TEXT,
	},
	answer: { title: "ANSWER", color: COLOR.answer, text: SAMPLE_ANSWER },
};

interface JudgeCriterionScene {
	inputs: readonly JudgeInput[];
	judgeQuestion: string;
	remember: string;
}

// The judge questions paraphrase ragson_sdk.evaluation.evaluators.decision_answer_judge.
const CRITERIA: Record<JudgeCriterion, JudgeCriterionScene> = {
	correctness_probability: {
		inputs: ["question", "expectedAnswer", "answer"],
		judgeQuestion:
			"Does the answer give the main answer of the expected answer, with no wrong fact?",
		remember:
			"Correct is the main quality score. The verdict and every duel read it, so a model judges the answers and not a word count.",
	},
	answer_completeness: {
		inputs: ["question", "expectedAnswer", "answer"],
		judgeQuestion:
			"Does the answer include every key fact of the expected answer?",
		remember:
			"Complete catches answers that are right but short. Read it with Correct: a long answer can be complete and wrong.",
	},
	context_faithfulness: {
		inputs: ["passages", "answer"],
		judgeQuestion: "Is every claim of the answer supported by the passages?",
		remember:
			"Faithful needs no expected answer. It finds claims that the model made up, but a faithful answer can repeat a wrong passage.",
	},
	question_relevance: {
		inputs: ["question", "answer"],
		judgeQuestion: "Does the answer address what the question asks?",
		remember:
			"Relevant needs no expected answer. It catches answers that drift off topic, not answers that are wrong.",
	},
};

const CARD_LEFT = 24;
const CARD_WIDTH = 300;
const CARD_HEIGHT = 92;
const CARD_PITCH = 108;
const CARD_TOP = 48;
const CARD_TEXT_CHARACTERS = 44;
const CARD_TEXT_LINES = 4;
const JUDGE_X = 470;
const JUDGE_Y = 190;
const JUDGE_WIDTH = 150;
const JUDGE_HEIGHT = 64;
const VERDICT_LEFT = 600;
const VERDICT_QUESTION_CHARACTERS = 44;
const BAR_TOP = 270;
const BAR_WIDTH = 330;
const BAR_HEIGHT = 8;
const READ_STEP_AT = 1600;
const ASK_STEP_AT = 3600;
const SCORE_STEP_AT = 5400;

function drawInputCard(
	parent: Element,
	card: InputCard,
	top: number,
): SVGGElement {
	const node = hidden(group(parent, CARD_LEFT, top));
	box(node, 0, 0, CARD_WIDTH, CARD_HEIGHT, 10, { class: "diagram-row" });
	label(node, 14, 20, card.title, "diagram-kind", {
		style: `fill:${card.color}`,
	});
	wrapWords(card.text, CARD_TEXT_CHARACTERS)
		.slice(0, CARD_TEXT_LINES)
		.forEach((line, index) => {
			label(node, 14, 40 + index * 15, line, "diagram-body");
		});
	return node;
}

export function judgeScene(criterion: JudgeCriterion): ExplainerScene {
	const criterionScene = CRITERIA[criterion];
	const probability = SAMPLE_JUDGE_PROBABILITIES[criterion];
	return (root, timeline) => {
		label(root, 24, 30, "JUDGE MODEL", "diagram-caption");
		label(
			root,
			936,
			30,
			captionOf(labelOfTopic(criterion)),
			"diagram-caption",
			{
				"text-anchor": "end",
			},
		);
		const edges = group(root);
		timeline.step(
			0,
			"What the judge reads",
			`${labelOfTopic(criterion)} gives the judge ${criterionScene.inputs.length} texts: ${criterionScene.inputs
				.map((input) => INPUT_CARDS[input].title.toLowerCase())
				.join(", ")}.`,
		);
		const cardCenters = criterionScene.inputs.map((input, index) => {
			const top = CARD_TOP + index * CARD_PITCH;
			const card = drawInputCard(root, INPUT_CARDS[input], top);
			timeline.show(card, 200 + index * 250, 450, 8);
			return top + CARD_HEIGHT / 2;
		});

		const judge = stageNode(root, {
			x: JUDGE_X,
			y: JUDGE_Y,
			width: JUDGE_WIDTH,
			height: JUDGE_HEIGHT,
			kind: "model",
			title: "Judge",
			detail: "decision model",
			callsModel: true,
		});
		timeline.step(
			READ_STEP_AT,
			"A second model reads them",
			"The judge is a decision model, chosen once for the whole experiment, so every contender is judged the same way.",
		);
		cardCenters.forEach((centerY, index) => {
			const path = strokePath(
				edges,
				curve(
					CARD_LEFT + CARD_WIDTH,
					centerY,
					JUDGE_X - JUDGE_WIDTH / 2,
					JUDGE_Y,
				),
				"diagram-edge-question",
			);
			const at = READ_STEP_AT + index * 200;
			timeline.to(path, { draw: [0, 1] }, at, 500, "out");
			packet(timeline, root, path, at + 300, COLOR.question);
		});
		activate(timeline, judge, READ_STEP_AT + 1200, COLOR.questionTint);

		timeline.step(
			ASK_STEP_AT,
			"One yes or no question",
			"The judge answers one question per criterion. It does not write a grade: it says yes or no.",
		);
		const verdict = hidden(group(root, VERDICT_LEFT, 120));
		label(verdict, 0, 0, "THE JUDGE IS ASKED", "diagram-kind", {
			style: `fill:${COLOR.question}`,
		});
		wrapWords(
			criterionScene.judgeQuestion,
			VERDICT_QUESTION_CHARACTERS,
		).forEach((line, index) => {
			label(verdict, 0, 24 + index * 18, line, "diagram-label");
		});
		timeline.show(verdict, ASK_STEP_AT, 450, 6);

		timeline.step(
			SCORE_STEP_AT,
			"The probability of yes is the score",
			`The judge is ${formatMetricValue(criterion, probability)} sure of yes. A value near 50% means the judge was not sure.`,
		);
		const bar = hidden(group(root, VERDICT_LEFT, BAR_TOP));
		box(bar, 0, 0, BAR_WIDTH, BAR_HEIGHT, BAR_HEIGHT / 2, {
			class: "diagram-track",
		});
		const fill = box(bar, 0, 0, 0, BAR_HEIGHT, BAR_HEIGHT / 2, {
			fill: COLOR.strong,
		});
		label(bar, 0, 30, "no", "diagram-mono-sm");
		label(bar, BAR_WIDTH, 30, "yes", "diagram-mono-sm", {
			"text-anchor": "end",
		});
		timeline.show(bar, SCORE_STEP_AT, 400);
		timeline.to(
			fill,
			{ width: [0, probability * BAR_WIDTH] },
			SCORE_STEP_AT + 200,
			900,
			"out",
		);
		scoreReadout(timeline, root, SCORE_STEP_AT + 900, {
			formula: METRIC_EXPLAINERS[criterion].formula,
			equation: `P(yes) = ${probability}`,
			score: probability,
			formatScore: (value) => formatMetricValue(criterion, value),
		});
		timeline.step(
			SCORE_STEP_AT + 3200,
			"What to remember",
			criterionScene.remember,
		);
	};
}
