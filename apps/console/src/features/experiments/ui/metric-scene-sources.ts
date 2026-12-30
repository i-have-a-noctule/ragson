import { formatScore } from "@/shared/lib/format";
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
	chip,
	chips,
	dim,
	dot,
	draw,
	FOUND,
	flow,
	formatWhole,
	light,
	line,
	MADE_UP,
	MADE_UP_TINT,
	MODEL,
	MODEL_TINT,
	STAGE_LEFT,
	stageTitle,
	text,
} from "@/shared/ui/explainer/explainer-marks";
import { answerOf, sampleScores } from "../model/answer-check-sample";
import { scoreReadout } from "./metric-scene-parts";

export const citationsOutsideScene: ExplainerScene = (root, timeline) => {
	const { cited, outside } = sampleScores("hybrid");
	const { passages } = answerOf("hybrid");
	const paths = [...new Set(passages.map(({ path }) => path))];
	timeline.step(
		0,
		"The answer names its sources",
		"Each claim ends with the path of a file, in brackets.",
	);
	stageTitle(root, STAGE_LEFT, 40, "Answer", ANSWER);
	const rows = [
		"You get 26 vacation days per fiscal year.",
		"Unused days are paid out in December.",
	].map((sentence, index) => {
		const y = 72 + index * 110;
		timeline.show(
			hidden(
				text(root, STAGE_LEFT, y, sentence, { size: 15, color: COLOR.strong }),
			),
			100 + index * 400,
		);
		const target = chip(root, STAGE_LEFT, y + 16, cited[index], 13, 28);
		timeline.show(target.node, 400 + index * 400);
		return target;
	});
	timeline.step(
		2000,
		"What the search really sent",
		"These are the files whose passages the model received.",
	);
	stageTitle(root, 580, 40, "Files the model received", FOUND);
	const sent = paths.map((path, index) => {
		const target = chip(root, 580, 58 + index * 52, path, 13, 30);
		timeline.show(target.node, 2200 + index * 160);
		return target;
	});
	timeline.step(
		3600,
		"Follow each citation",
		"The first one leads to a file that was sent. The second one leads nowhere.",
	);
	rows.forEach((row, index) => {
		const home = sent.find((entry) => entry.word === row.word);
		const at = 3900 + index * 1700;
		const y = row.y + 14;
		if (home) {
			draw(
				timeline,
				flow(root, row.x + row.width, y, home.x, home.y + 15),
				at,
				700,
			);
			light(timeline, home, at + 650);
			light(timeline, row, at + 650);
		} else {
			draw(
				timeline,
				flow(root, row.x + row.width, y, 500, y + 60, MADE_UP),
				at,
				700,
			);
			timeline.show(
				hidden(
					text(root, 510, y + 65, "was never sent", {
						size: 14,
						color: MADE_UP,
					}),
				),
				at + 650,
			);
			light(timeline, row, at + 650, MADE_UP, MADE_UP_TINT);
		}
	});
	timeline.step(
		7300,
		"Citations outside context",
		"The score is a count, and lower is better. A path that was never sent is an invented source.",
	);
	scoreReadout(timeline, root, 7400, {
		formula: "cited paths not among the retrieved paths",
		equation: `${cited.length} cited, ${cited.length - outside.length} received`,
		score: outside.length,
		formatScore: formatWhole,
	});
};

export const contextSimilarityScene: ExplainerScene = (root, timeline) => {
	const { passages } = answerOf("rerank");
	const origin = { x: 190, y: 340 };
	const questionAngle = 78;
	const ray = (
		degrees: number,
		length: number,
		color: string,
		at: number,
		width = 2,
	) => {
		const angle = (degrees * Math.PI) / 180;
		const tip = {
			x: origin.x + Math.cos(angle) * length,
			y: origin.y - Math.sin(angle) * length,
		};
		draw(
			timeline,
			line(root, origin.x, origin.y, tip.x, tip.y, color, width),
			at,
			600,
		);
		timeline.show(
			hidden(dot(root, tip.x, tip.y, 6, color).node),
			at + 450,
			200,
		);
		return tip;
	};
	timeline.step(
		0,
		"The question becomes an arrow",
		"The embedding model turns a text into a direction. Texts with a similar meaning point the same way.",
	);
	const question = ray(questionAngle, 270, MODEL, 300, 2.5);
	timeline.show(
		hidden(
			text(root, question.x + 14, question.y + 4, "the question", {
				size: 14,
				color: MODEL,
				weight: 500,
			}),
		),
		900,
	);
	timeline.step(
		2600,
		"Every passage is an arrow too",
		"The smaller the angle to the question, the closer the meaning.",
	);
	passages.forEach((passage, index) => {
		const angle =
			questionAngle - (Math.acos(passage.similarity) * 180) / Math.PI;
		const isBest = index === 0;
		const tip = ray(
			angle,
			[200, 310, 330][index],
			isBest ? FOUND : COLOR.subtle,
			2800 + index * 500,
		);
		timeline.show(
			hidden(
				text(
					root,
					tip.x + 14,
					tip.y + (isBest ? 16 : 4),
					passage.title.replace("Paid time off policy, ", ""),
					{ size: 13, color: isBest ? FOUND : COLOR.muted },
				),
			),
			3300 + index * 500,
		);
	});
	timeline.step(
		5000,
		"Measure the angles",
		"The cosine of the angle is 1 for the same direction and 0 for a right angle.",
	);
	passages.forEach((passage, index) => {
		const y = 236 + index * 36;
		const row = hidden(group(root, 580, y));
		text(row, 0, 0, passage.title.replace("Paid time off policy, ", ""), {
			size: 13,
			color: index ? COLOR.muted : COLOR.strong,
		});
		text(row, 356, 0, passage.similarity.toFixed(2), {
			mono: true,
			size: 14,
			anchor: "end",
			color: index ? COLOR.muted : FOUND,
		});
		timeline.show(row, 5200 + index * 300);
		bar(
			timeline,
			root,
			580,
			y + 8,
			356,
			5300 + index * 300,
			passage.similarity,
			{ height: 5, color: index ? COLOR.subtle : FOUND },
		);
	});
	timeline.step(
		7000,
		"Question-context similarity",
		"Only the nearest passage counts. A low value means the search found nothing close.",
	);
	scoreReadout(timeline, root, 7100, {
		formula: "max over passages of cosine(question, passage)",
		equation: `max(${passages.map(({ similarity }) => similarity.toFixed(2)).join(", ")})`,
		score: passages[0]?.similarity ?? 0,
		formatScore,
	});
};

export const overRefusalScene: ExplainerScene = (root, timeline) => {
	const cells = [
		{
			x: 340,
			y: 88,
			title: "Fine",
			note: "It read a near passage and answered.",
		},
		{
			x: 640,
			y: 88,
			title: "Risky",
			note: "Another check catches this one.",
		},
		{
			x: 340,
			y: 212,
			title: "Over-refusal",
			note: "The passage was near, and it gave up.",
		},
		{
			x: 640,
			y: 212,
			title: "Honest",
			note: "Nothing near was found, so it says so.",
		},
	];
	timeline.step(
		0,
		"Two questions about one answer",
		"Did the model refuse? And was a passage near the question, at 0.30 or more?",
	);
	text(root, 480, 40, "Nearest passage 0.30 or more", {
		anchor: "middle",
		size: 13,
		color: COLOR.muted,
	});
	text(root, 780, 40, "Nothing near", {
		anchor: "middle",
		size: 13,
		color: COLOR.muted,
	});
	text(root, STAGE_LEFT, 146, "The model answers", {
		size: 13,
		color: COLOR.muted,
	});
	text(root, STAGE_LEFT, 270, "The model refuses", {
		size: 13,
		color: COLOR.muted,
	});
	const [fine, risky, overRefusal, honest] = cells.map((cell, index) => {
		const block = group(root, cell.x, cell.y - 24);
		const frame = box(block, 0, 0, 280, 108, 10, { fill: COLOR.nested });
		const name = text(block, 20, 44, cell.title, {
			size: 18,
			color: COLOR.strong,
			weight: 500,
		});
		text(block, 20, 70, cell.note, { size: 13, color: COLOR.muted });
		timeline.show(block, 200 + index * 160);
		return { frame, name, block };
	});
	timeline.step(
		2400,
		"A refusal",
		"This answer says only: This is not covered by the knowledge base.",
	);
	const marker = hidden(dot(root, 318, 118, 8, ANSWER).node);
	timeline.show(marker, 2500);
	timeline.to(marker, { y: [118, 242] }, 2900, 700);
	dim(timeline, fine.block, 3300, 0.35);
	dim(timeline, risky.block, 3300, 0.35);
	timeline.step(
		4600,
		"But a passage was near",
		"The best passage has a similarity of 0.82. The answer was probably within reach.",
	);
	timeline.to(
		overRefusal.frame,
		{ fill: [COLOR.nested, MADE_UP_TINT] },
		5000,
		400,
	);
	timeline.to(overRefusal.name, { fill: [COLOR.strong, MADE_UP] }, 5000, 400);
	dim(timeline, honest.block, 5000, 0.35);
	timeline.step(
		6600,
		"Over-refusal",
		"One for this corner, zero for the other three. The mean is the share of over-refusals.",
	);
	scoreReadout(timeline, root, 6700, {
		formula:
			"1 if the answer refuses and question-context similarity ≥ threshold, else 0",
		equation: "refused, and 0.82 ≥ 0.30",
		score: 1,
		formatScore,
	});
};

export const agreementScene: ExplainerScene = (root, timeline) => {
	const { ownFigures, pairs, agreement: value } = sampleScores("rerank");
	timeline.step(
		0,
		"Four answers to one question",
		"Only the figures are compared: numbers, times and identifiers.",
	);
	stageTitle(root, STAGE_LEFT, 40, answerOf("rerank").name, COLOR.strong);
	const own = chips(root, STAGE_LEFT, 54, ownFigures, {
		size: 16,
		height: 36,
		gap: 10,
	});
	own.forEach((figure, index) => {
		timeline.show(figure.node, 200 + index * 120);
	});
	pairs.forEach((pair, row) => {
		const y = 140 + row * 72;
		const at = 1800 + row * 1900;
		const { name } = pair;
		timeline.step(
			at,
			`Against ${name}`,
			`${pair.shared.length} shared of ${pair.all.length} different figures: an overlap of ${(pair.value ?? 0).toFixed(2)}.`,
		);
		timeline.show(
			hidden(
				text(root, STAGE_LEFT, y + 22, name, { size: 14, color: COLOR.muted }),
			),
			at,
		);
		chips(root, 210, y, [...pair.figures], {
			size: 15,
			height: 34,
			gap: 10,
		}).forEach((figure, index) => {
			timeline.show(figure.node, at + 100 + index * 100);
			if (pair.shared.includes(figure.word))
				light(timeline, figure, at + 700 + index * 120, MODEL, MODEL_TINT);
			else dim(timeline, figure.node, at + 700 + index * 120, 0.45);
		});
		bar(timeline, root, 560, y + 14, 260, at + 1000, pair.value ?? 0, {
			height: 8,
			color: MODEL,
		});
		timeline.show(
			hidden(
				text(root, 936, y + 22, `${pair.shared.length} ÷ ${pair.all.length}`, {
					mono: true,
					size: 14,
					anchor: "end",
					color: COLOR.strong,
				}),
			),
			at + 1100,
		);
	});
	const end = 1800 + pairs.length * 1900 + 200;
	timeline.step(
		end,
		"Agreement with others",
		"The mean overlap. It finds the odd one out, but contenders can agree on the same mistake.",
	);
	scoreReadout(timeline, root, end + 100, {
		formula: "mean over the other answers of |shared figures| ÷ |all figures|",
		equation: `(${pairs.map((pair) => (pair.value ?? 0).toFixed(2)).join(" + ")}) ÷ ${pairs.length}`,
		score: value ?? 0,
		formatScore,
	});
};
