import { wrapWords } from "@/shared/lib/explainer-text";
import { formatPercent } from "@/shared/lib/format";
import {
	COLOR,
	type ExplainerScene,
	group,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	ANSWER,
	bar,
	chips,
	dim,
	draw,
	drop,
	FOUND,
	flow,
	light,
	page,
	stageTitle,
	text,
} from "@/shared/ui/explainer/explainer-marks";
import { isStopWord, wordsOf } from "../model/answer-check-formulas";
import { answerOf, EXPECTED, sampleScores } from "../model/answer-check-sample";
import { scoreReadout } from "./metric-scene-parts";

const STAGE_LEFT = 24;

export const tokenRecallScene: ExplainerScene = (root, timeline) => {
	const { prose, recall } = sampleScores("just_grep");
	const threads = group(root);
	timeline.step(
		0,
		"Two texts",
		"The expected answer of the test set, and the answer of one contender.",
	);
	stageTitle(root, STAGE_LEFT, 40, "Expected answer", FOUND);
	const expected = chips(root, STAGE_LEFT, 54, wordsOf(EXPECTED), {
		size: 13,
		height: 26,
		maxWidth: 900,
	});
	stageTitle(root, STAGE_LEFT, 192, "Answer", ANSWER);
	const answer = chips(root, STAGE_LEFT, 206, wordsOf(prose), {
		size: 13,
		height: 26,
		maxWidth: 900,
	});
	[...expected, ...answer].forEach((word, index) => {
		timeline.show(word.node, 60 + index * 26, 240);
	});
	timeline.step(
		2300,
		"Drop the small words",
		"Words such as you, of and the say nothing about the facts, so they do not count.",
	);
	for (const word of [...expected, ...answer])
		if (isStopWord(word.word)) dim(timeline, word.node, 2500, 0.18);
	const seen = new Set<string>();
	for (const word of expected) {
		if (isStopWord(word.word)) continue;
		if (seen.has(word.word)) dim(timeline, word.node, 3200, 0.18);
		seen.add(word.word);
	}
	timeline.step(
		4200,
		"Look for each expected word",
		`${recall.found.length} of the ${recall.wanted.length} expected words are in the answer. Their order does not count.`,
	);
	recall.found.forEach((word, index) => {
		const from = expected.find((entry) => entry.word === word);
		const to = answer.find((entry) => entry.word === word);
		if (!from || !to) return;
		const at = 4500 + index * 340;
		light(timeline, from, at);
		draw(
			timeline,
			drop(
				threads,
				from.x + from.width / 2,
				from.y + 26,
				to.x + to.width / 2,
				to.y,
			),
			at + 60,
			320,
		);
		light(timeline, to, at + 280);
	});
	const missing = recall.wanted.filter((word) => !recall.found.includes(word));
	timeline.show(
		hidden(
			text(root, STAGE_LEFT, 330, `Not in the answer: ${missing.join(", ")}`, {
				size: 13,
				color: COLOR.muted,
			}),
		),
		7900,
	);
	timeline.step(
		8300,
		"Token recall",
		"The answer says it in other words, so a word count scores it lower than its meaning.",
	);
	scoreReadout(timeline, root, 8400, {
		formula:
			"expected content words found in the answer ÷ expected content words",
		equation: `${recall.found.length} ÷ ${recall.wanted.length}`,
		score: recall.value ?? 0,
		formatScore: formatPercent,
	});
};

export const sentenceSupportScene: ExplainerScene = (root, timeline) => {
	const { support } = sampleScores("hybrid");
	const { passages } = answerOf("hybrid");
	timeline.step(
		0,
		"Take the answer apart",
		"Each sentence becomes its content words. The citations are removed first.",
	);
	stageTitle(root, 640, 40, "Passages the model read", FOUND);
	passages.forEach((passage, index) => {
		const sheet = page(root, 640, 54 + index * 88, 296, 74, FOUND, 0);
		sheet.frame.setAttribute("stroke-opacity", "0.5");
		wrapWords(passage.text, 46)
			.slice(0, 3)
			.forEach((content, row) => {
				text(sheet.node, 12, 22 + row * 18, content, {
					size: 12,
					color: COLOR.muted,
				});
			});
		timeline.show(sheet.node, 100 + index * 120);
	});
	const rows = support.sentences.map((sentence, row) => {
		stageTitle(root, STAGE_LEFT, 40 + row * 150, `Sentence ${row + 1}`, ANSWER);
		const words = chips(root, STAGE_LEFT, 54 + row * 150, sentence.words, {
			size: 13,
			height: 26,
			maxWidth: 560,
		});
		words.forEach((word, index) => {
			timeline.show(word.node, 200 + row * 200 + index * 60, 260);
		});
		return { sentence, words };
	});
	rows.forEach(({ sentence, words }, row) => {
		const at = 2200 + row * 2600;
		timeline.step(
			at,
			row === 0 ? "Is each word in a passage?" : "Now the next sentence",
			row === 0
				? "Six of the seven words are there. Only the word get is not."
				: "No passage talks about a payout. Only unused and days are found.",
		);
		words.forEach((word, index) => {
			if (support.vocabulary.has(word.word))
				light(timeline, word, at + 200 + index * 180);
			else dim(timeline, word.node, at + 200 + index * 180, 0.5);
		});
		draw(
			timeline,
			flow(root, 560, 67 + row * 150, 636, 130, FOUND),
			at + 100,
			600,
		);
		bar(
			timeline,
			root,
			STAGE_LEFT,
			126 + row * 150,
			420,
			at + 1500,
			sentence.value ?? 0,
			{ height: 8, color: FOUND },
		);
		timeline.show(
			hidden(
				text(
					root,
					456,
					135 + row * 150,
					`${sentence.supported} of ${sentence.words.length}`,
					{ mono: true, size: 13, color: COLOR.strong },
				),
			),
			at + 1700,
		);
	});
	const values = support.sentences.map(({ value }) => (value ?? 0).toFixed(2));
	timeline.step(
		7600,
		"Sentence support",
		"The mean of the sentences. One made-up sentence pulls the whole score down.",
	);
	scoreReadout(timeline, root, 7700, {
		formula:
			"mean over sentences of (words found in the passages ÷ sentence words)",
		equation: `(${values.join(" + ")}) ÷ ${values.length}`,
		score: support.value ?? 0,
		formatScore: formatPercent,
	});
};
