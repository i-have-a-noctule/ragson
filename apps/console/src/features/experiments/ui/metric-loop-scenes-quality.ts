import { formatPercent, formatScore } from "@/shared/lib/format";
import {
	box,
	COLOR,
	type ExplainerScene,
	group,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	ANSWER,
	bar,
	chips,
	counter,
	dim,
	dot,
	draw,
	drop,
	FOUND,
	FOUND_TINT,
	flow,
	light,
	MODEL,
	node,
	page,
	pulse,
	REST,
	text,
} from "@/shared/ui/explainer/explainer-marks";
import {
	isStopWord,
	meanOf,
	tokenRecall,
} from "../model/answer-check-formulas";
import {
	type JudgeCriterion,
	longestCommonSequence,
	rougeL,
	SAMPLE_EXPECTED_RANKS,
	SAMPLE_EXPECTED_SOURCES,
	SAMPLE_JUDGE_PROBABILITIES,
	SAMPLE_RANKED_SOURCES,
	SAMPLE_RETRIEVAL,
} from "../model/metric-explainer-sample";

const judgeLoop =
	(reads: readonly string[], probability: number): ExplainerScene =>
	(root, timeline) => {
		reads.forEach((name, index) => {
			const y = 16 + index * 38 + (reads.length === 2 ? 14 : 0);
			const sheet = page(
				root,
				12,
				y,
				30,
				28,
				name === "Answer" ? ANSWER : name === "Question" ? MODEL : FOUND,
				3,
			);
			text(root, 50, y + 18, name, { color: COLOR.muted });
			timeline.show(sheet.node, 60 + index * 160, 300, 0);
			const path = flow(root, 116, y + 14, 158, 68, MODEL);
			draw(timeline, path, 420 + index * 160, 420);
		});
		const model = node(root, 158, 50, 62, 36, "Judge");
		pulse(timeline, model.frame, 1100);
		text(root, 236, 40, "Yes", { color: COLOR.strong });
		bar(timeline, root, 236, 48, 72, 1500, probability, { color: MODEL });
		const no = hidden(text(root, 236, 76, "No", { color: COLOR.subtle }));
		timeline.show(no, 1500);
		bar(timeline, root, 236, 84, 72, 1500, 1 - probability, {
			color: COLOR.subtle,
		});
		counter(timeline, root, 308, 138, 2000, probability, formatPercent);
	};

const ROUGE_ANSWER = ["26", "days", "off", "a", "year"];
const ROUGE_EXPECTED = ["26", "vacation", "days", "per", "year"];

export const rougeLoop: ExplainerScene = (root, timeline) => {
	const answer = chips(root, 12, 14, ROUGE_ANSWER);
	const expected = chips(root, 12, 74, ROUGE_EXPECTED);
	const rouge = rougeL(ROUGE_ANSWER.join(" "), ROUGE_EXPECTED.join(" "));
	const { answerPositions, expectedPositions } = longestCommonSequence(
		ROUGE_ANSWER,
		ROUGE_EXPECTED,
	);
	answerPositions.forEach((position, index) => {
		const a = answer[position];
		const b = expected[expectedPositions[index]];
		const at = 500 + index * 420;
		light(timeline, a, at);
		light(timeline, b, at + 200);
		draw(
			timeline,
			drop(root, a.x + a.width / 2, 36, b.x + b.width / 2, 74),
			at,
			320,
		);
	});
	const note = hidden(
		text(root, 12, 136, `${answerPositions.length} shared, in order`, {
			color: COLOR.muted,
		}),
	);
	timeline.show(note, 1900);
	counter(timeline, root, 308, 138, 2100, rouge?.f1 ?? 0, formatScore);
};

type Retrieval =
	| "hit_rate_at_k"
	| "precision_at_k"
	| "source_recall"
	| "mean_reciprocal_rank"
	| "normalized_discounted_cumulative_gain";

const retrievalLoop =
	(topic: Retrieval): ExplainerScene =>
	(root, timeline) => {
		const expected = new Set(SAMPLE_EXPECTED_RANKS.map((rank) => rank - 1));
		const isOrdered =
			topic === "mean_reciprocal_rank" ||
			topic === "normalized_discounted_cumulative_gain";
		for (let rank = 0; rank < 5; rank++) {
			const row = group(root, 12, 10 + rank * 21);
			text(row, 0, 13, String(rank + 1), { color: COLOR.subtle, mono: true });
			const frame = box(row, 16, 2, 150, 16, 4, { fill: REST });
			box(row, 24, 8.5, 70 + ((rank * 23) % 50), 3, 1.5, {
				fill: COLOR.strongBorder,
			});
			timeline.show(row, 60 + rank * 90, 260, 5);
			if (!expected.has(rank)) {
				if (topic === "precision_at_k") dim(timeline, row, 1500);
				continue;
			}
			if (topic === "mean_reciprocal_rank" && rank === 3) {
				dim(timeline, row, 1500, 0.4);
				continue;
			}
			timeline.to(
				frame,
				{ fill: [REST, FOUND_TINT], stroke: ["transparent", FOUND] },
				800 + rank * 160,
				280,
				"out",
			);
			if (isOrdered) {
				const gain =
					topic === "mean_reciprocal_rank"
						? 1 / (rank + 1)
						: 1 / Math.log2(rank + 2);
				bar(timeline, root, 188, 17 + rank * 21, 66, 1400 + rank * 120, gain, {
					color: FOUND,
				});
				const value = hidden(
					text(root, 308, 23 + rank * 21, gain.toFixed(2), {
						anchor: "end",
						mono: true,
						color: FOUND,
					}),
				);
				timeline.show(value, 1600 + rank * 120);
			}
		}
		if (topic === "source_recall")
			SAMPLE_EXPECTED_SOURCES.forEach((_, index) => {
				const state =
					index < SAMPLE_EXPECTED_RANKS.length ? "found" : "missing";
				const mark = dot(root, 190, 26 + index * 24, 5, REST);
				timeline.to(
					mark.circle,
					{ fill: [REST, state === "found" ? FOUND : COLOR.strongBorder] },
					1500 + index * 260,
					240,
				);
				const name = hidden(
					text(root, 204, 30 + index * 24, state, {
						color: state === "found" ? FOUND : COLOR.subtle,
					}),
				);
				timeline.show(name, 1500 + index * 260);
			});
		const results: Record<
			Retrieval,
			[string, number, (value: number) => string]
		> = {
			hit_rate_at_k: [
				"at least one found",
				SAMPLE_RETRIEVAL.hitRate,
				formatPercent,
			],
			precision_at_k: [
				`${SAMPLE_EXPECTED_RANKS.length} useful of ${SAMPLE_RANKED_SOURCES.length} sent`,
				SAMPLE_RETRIEVAL.precision,
				formatPercent,
			],
			source_recall: [
				`${SAMPLE_EXPECTED_RANKS.length} found of ${SAMPLE_EXPECTED_SOURCES.length} needed`,
				SAMPLE_RETRIEVAL.recall,
				formatPercent,
			],
			mean_reciprocal_rank: [
				"1 ÷ first useful rank",
				SAMPLE_RETRIEVAL.reciprocalRank,
				formatScore,
			],
			normalized_discounted_cumulative_gain: [
				"gain ÷ best order",
				SAMPLE_RETRIEVAL.normalizedGain,
				formatScore,
			],
		};
		const [note, value, format] = results[topic];
		timeline.show(
			hidden(text(root, 12, 138, note, { color: COLOR.muted })),
			2100,
		);
		counter(timeline, root, 308, 138, 2200, value, format);
	};

const RECALL_EXPECTED = ["the", "26", "days", "per", "year", "carry", "over"];
const RECALL_ANSWER = "You get 26 days per year";

export const tokenRecallLoop: ExplainerScene = (root, timeline) => {
	const { wanted, found, value } = tokenRecall(
		RECALL_ANSWER,
		RECALL_EXPECTED.join(" "),
	);
	text(root, 12, 16, "Expected answer", { color: COLOR.subtle, size: 11 });
	const words = chips(root, 12, 24, RECALL_EXPECTED, { size: 11, gap: 4 });
	words.forEach((word) => {
		if (isStopWord(word.word)) dim(timeline, word.node, 500, 0.2);
		else if (found.includes(word.word))
			light(timeline, word, 1100 + words.indexOf(word) * 170);
	});
	text(root, 12, 82, "Answer", { color: COLOR.subtle, size: 11 });
	const sentence = hidden(
		text(root, 56, 82, RECALL_ANSWER, { color: COLOR.strong }),
	);
	timeline.show(sentence, 850);
	timeline.show(
		hidden(
			text(root, 12, 138, `${found.length} of ${wanted.length} content words`, {
				color: COLOR.muted,
			}),
		),
		2100,
	);
	counter(timeline, root, 308, 138, 2200, value ?? 0, formatPercent);
};

export const sentenceSupportLoop: ExplainerScene = (root, timeline) => {
	const sheet = page(root, 262, 16, 46, 62, FOUND, 6);
	timeline.show(sheet.node, 60, 300);
	text(root, 285, 94, "passages", {
		anchor: "middle",
		size: 11,
		color: COLOR.subtle,
	});
	const sentences = [
		{ found: 6, total: 6 },
		{ found: 2, total: 5 },
	];
	sentences.forEach(({ found, total }, row) => {
		const y = 18 + row * 44;
		for (let index = 0; index < total; index++) {
			const word = box(root, 12 + index * 30, y, 25, 12, 3, { fill: REST });
			const isFound = index < found;
			timeline.to(
				word,
				{ fill: [REST, isFound ? FOUND : COLOR.strongBorder] },
				500 + row * 800 + index * 100,
				200,
				"out",
			);
		}
		const path = flow(root, 198, y + 6, 262, 46);
		draw(timeline, path, 450 + row * 800, 500);
		timeline.show(
			hidden(
				text(root, 12, y + 28, `${found} of ${total} words found`, {
					size: 11,
					color: COLOR.muted,
				}),
			),
			1050 + row * 800,
		);
	});
	timeline.show(
		hidden(
			text(root, 12, 138, "mean of the sentences", { color: COLOR.muted }),
		),
		2300,
	);
	counter(
		timeline,
		root,
		308,
		138,
		2400,
		meanOf(sentences.map(({ found, total }) => found / total)) ?? 0,
		formatPercent,
	);
};

export const judgeLoops: Readonly<Record<JudgeCriterion, ExplainerScene>> = {
	correctness_probability: judgeLoop(
		["Question", "Expected", "Answer"],
		SAMPLE_JUDGE_PROBABILITIES.correctness_probability,
	),
	answer_completeness: judgeLoop(
		["Question", "Expected", "Answer"],
		SAMPLE_JUDGE_PROBABILITIES.answer_completeness,
	),
	context_faithfulness: judgeLoop(
		["Passages", "Answer"],
		SAMPLE_JUDGE_PROBABILITIES.context_faithfulness,
	),
	question_relevance: judgeLoop(
		["Question", "Answer"],
		SAMPLE_JUDGE_PROBABILITIES.question_relevance,
	),
};

export const retrievalLoops: Readonly<Record<Retrieval, ExplainerScene>> = {
	hit_rate_at_k: retrievalLoop("hit_rate_at_k"),
	precision_at_k: retrievalLoop("precision_at_k"),
	source_recall: retrievalLoop("source_recall"),
	mean_reciprocal_rank: retrievalLoop("mean_reciprocal_rank"),
	normalized_discounted_cumulative_gain: retrievalLoop(
		"normalized_discounted_cumulative_gain",
	),
};
