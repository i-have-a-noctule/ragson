import { formatPercent } from "@/shared/lib/format";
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
	draw,
	drop,
	flow,
	light,
	MODEL,
	MODEL_TINT,
	node,
	pulse,
	STAGE_LEFT,
	stageTitle,
	text,
} from "@/shared/ui/explainer/explainer-marks";
import { QUESTION, sampleScores } from "../model/answer-check-sample";
import { scoreReadout } from "./metric-scene-parts";

export const customMetricScene: ExplainerScene = (root, timeline) => {
	const { prose } = sampleScores("rerank");
	timeline.step(
		0,
		"You write one yes or no question",
		"The words in double braces are places. Each answer of the experiment fills them.",
	);
	stageTitle(root, STAGE_LEFT, 40, "Your instruction", MODEL);
	const card = group(root, STAGE_LEFT, 54);
	box(card, 0, 0, 560, 120, 10, { fill: COLOR.nested });
	text(card, 18, 32, "Question:", { size: 14 });
	text(card, 18, 62, "Answer:", { size: 14 });
	text(card, 18, 96, "Is the answer concise?", {
		size: 14,
		color: COLOR.strong,
		weight: 500,
	});
	const slots = [
		chip(card, 96, 15, "{{question}}", 13, 26),
		chip(card, 96, 45, "{{answer}}", 13, 26),
	];
	slots.forEach((slot, index) => {
		light(timeline, slot, 700 + index * 300, MODEL, MODEL_TINT);
	});
	timeline.step(
		2300,
		"The answer moves in",
		"For each answer, the places take the real question and the real text.",
	);
	[QUESTION, prose].forEach((content, index) => {
		const value = hidden(
			text(card, 96, 32 + index * 30, `${content.slice(0, 58)}...`, {
				size: 14,
				color: index ? ANSWER : MODEL,
			}),
		);
		const slot = slots[index];
		if (slot)
			timeline.to(slot.node, { opacity: [1, 0] }, 2700 + index * 500, 250);
		timeline.show(value, 2900 + index * 500, 350, 8);
	});
	timeline.step(
		4400,
		"One decision",
		"The decision model does not write a review. It gives the chance of pass and the chance of fail.",
	);
	const model = node(
		root,
		STAGE_LEFT,
		250,
		170,
		60,
		"Decision model",
		MODEL,
		14,
	);
	draw(timeline, drop(root, 109, 174, 109, 250, MODEL), 4500, 400);
	pulse(timeline, model.frame, 4900);
	[
		["Pass", 0.94, "gives what the question asks, no filler"],
		["Fail", 0.06, "repeats itself or adds unrelated detail"],
	].forEach(([name, value, note], index) => {
		const y = 264 + index * 44;
		draw(
			timeline,
			flow(root, 194, 280, 246, y, index ? COLOR.strongBorder : MODEL),
			5200,
			300,
		);
		text(root, 256, y + 5, String(name), { size: 14, color: COLOR.strong });
		bar(timeline, root, 306, y - 3, 250, 5500, Number(value), {
			height: 9,
			color: index ? COLOR.subtle : MODEL,
		});
		timeline.show(
			hidden(
				text(root, 576, y + 5, String(note), { size: 13, color: COLOR.muted }),
			),
			5700,
		);
	});
	timeline.step(
		7000,
		"Your own column",
		"The score is the chance of pass. It is evidence next to Correct, and never picks the winner.",
	);
	scoreReadout(timeline, root, 7100, {
		formula: "P(decision model says pass), one call for each answer",
		equation: "one more column on the Scoreboard",
		score: 0.94,
		formatScore: formatPercent,
	});
};
