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
	chip,
	dot,
	FOUND,
	FOUND_TINT,
	formatWhole,
	light,
	MADE_UP,
	MADE_UP_TINT,
	MODEL,
	STAGE_LEFT,
	stageTitle,
	text,
} from "@/shared/ui/explainer/explainer-marks";
import { answerOf, QUESTION, sampleScores } from "../model/answer-check-sample";
import { scoreReadout } from "./metric-scene-parts";

export const passedChecksScene: ExplainerScene = (root, timeline) => {
	const gates = [
		{
			x: 280,
			name: "No unsupported figure",
			note: "every number has a source",
		},
		{
			x: 500,
			name: "At most 10% hallucinated",
			note: "the detector flags little",
		},
		{
			x: 720,
			name: "Passages near the question",
			note: "or the answer is a refusal",
		},
	];
	const stops = new Map([
		[4, 0],
		[9, 0],
		[13, 1],
	]);
	timeline.step(
		0,
		"Twenty answers",
		"Every answer goes through the same three checks. None of them needs an expected answer.",
	);
	const answers = Array.from({ length: 20 }, (_, index) => {
		const mark = dot(
			root,
			50 + Math.floor(index / 10) * 26,
			78 + (index % 10) * 25,
			8,
			COLOR.body,
		);
		timeline.show(mark.node, 80 + index * 40, 200);
		return mark;
	});
	for (const [index, gate] of gates.entries()) {
		const gateNode = group(root, gate.x, 0);
		box(gateNode, -3, 62, 6, 260, 3, { fill: COLOR.strongBorder });
		text(gateNode, 0, 34, gate.name, {
			anchor: "middle",
			size: 13,
			color: COLOR.strong,
			weight: 500,
		});
		text(gateNode, 0, 50, gate.note, {
			anchor: "middle",
			size: 12,
			color: COLOR.subtle,
		});
		timeline.show(gateNode, 700 + index * 180);
	}
	const lastX = [230, 230, 230];
	const steps = [
		[
			2200,
			"Check 1: figures",
			"Two answers name a number that is in no passage. They stop here.",
		],
		[
			4400,
			"Check 2: made-up text",
			"The detector flags more than 10% of one answer.",
		],
		[
			6600,
			"Check 3: near the question",
			"The other answers rest on passages with a similarity of 0.30 or more.",
		],
	] as const;
	steps.forEach(([at, name, body], gateIndex) => {
		timeline.step(at, name, body);
		answers.forEach((mark, index) => {
			const stop = stops.get(index);
			if (stop !== undefined && stop < gateIndex) return;
			const start = at + 200 + (index % 10) * 50;
			const column = Math.floor(index / 10) * 26;
			const from =
				gateIndex === 0 ? 50 + column : gates[gateIndex - 1].x + 40 + column;
			const gateX = gates[gateIndex].x;
			if (stop === gateIndex) {
				timeline.to(mark.node, { x: [from, gateX - 18] }, start, 700, "out");
				timeline.to(
					mark.circle,
					{ fill: [COLOR.body, MADE_UP] },
					start + 600,
					250,
				);
				lastX[gateIndex] = gateX;
			} else {
				timeline.to(
					mark.node,
					{ x: [from, gateX + 40 + column] },
					start,
					1100,
					"inOut",
				);
				if (gateIndex === 2)
					timeline.to(
						mark.circle,
						{ fill: [COLOR.body, MODEL] },
						start + 900,
						250,
					);
			}
		});
	});
	timeline.step(
		8800,
		"Passed checks",
		"An answer passes when no check fails. A passed answer can still be wrong.",
	);
	scoreReadout(timeline, root, 8900, {
		formula: "answers that pass every check ÷ answers",
		equation: "17 ÷ 20",
		score: 17 / 20,
		formatScore: formatPercent,
	});
};

export const unsupportedFiguresScene: ExplainerScene = (root, timeline) => {
	const { figures } = sampleScores("hybrid");
	timeline.step(
		0,
		"Read the answer",
		"Numbers, times, identifiers and proper names are easy to check, so they are picked out.",
	);
	stageTitle(root, STAGE_LEFT, 40, "Answer", ANSWER);
	const first = text(
		root,
		STAGE_LEFT,
		70,
		"You get 26 vacation days per fiscal year.",
		{ size: 16, color: COLOR.strong },
	);
	const second = text(
		root,
		STAGE_LEFT,
		98,
		"Unused days are paid out with the December payroll of 2026.",
		{ size: 16, color: COLOR.strong },
	);
	timeline.show(first, 100);
	timeline.show(second, 300);
	const items = ["26", "December", "2026"].map((figure, index) => {
		const target = chip(root, STAGE_LEFT + index * 150, 140, figure, 15, 32);
		timeline.show(target.node, 1100 + index * 260);
		return target;
	});
	timeline.step(
		2600,
		"Look for each one",
		"A figure is supported when it is in the question or in a passage.",
	);
	stageTitle(root, 560, 40, "Question and passages", FOUND);
	const sources = [
		`Question: ${QUESTION.slice(0, 42)}...`,
		"26 vacation days per fiscal year",
		"22 vacation days per fiscal year",
		"up to 4 weeks of sabbatical",
	].map((content, index) => {
		const row = group(root, 560, 54 + index * 46);
		const frame = box(row, 0, 0, 376, 36, 6, { fill: COLOR.nested });
		text(row, 14, 23, content, { size: 13, color: COLOR.body });
		timeline.show(row, 2700 + index * 120);
		return frame;
	});
	items.forEach((item, index) => {
		const at = 3700 + index * 1100;
		const isKnown = !figures.includes(item.word);
		const scan = hidden(box(root, 552, 54, 4, 36, 2, { fill: MODEL }));
		timeline.to(scan, { opacity: [0, 1] }, at, 80);
		const moving = group(root);
		moving.appendChild(scan);
		timeline.to(moving, { y: [0, isKnown ? 46 : 138] }, at, 600, "inOut");
		timeline.to(scan, { opacity: [1, 0] }, at + 700, 120);
		light(
			timeline,
			item,
			at + 650,
			isKnown ? FOUND : MADE_UP,
			isKnown ? FOUND_TINT : MADE_UP_TINT,
		);
		const source = sources[1];
		if (isKnown && source)
			timeline.to(source, { fill: [COLOR.nested, FOUND_TINT] }, at + 600, 260);
		const note = hidden(
			text(root, item.x, 196, isKnown ? "in a passage" : "nowhere", {
				size: 13,
				color: isKnown ? FOUND : MADE_UP,
			}),
		);
		timeline.show(note, at + 700);
	});
	timeline.step(
		7200,
		"Unsupported figures",
		"The score is a count, and lower is better. A total that the model computed counts too.",
	);
	scoreReadout(timeline, root, 7300, {
		formula:
			"figures in the answer that are not in the question or the passages",
		equation: figures.join(" + "),
		score: figures.length,
		formatScore: formatWhole,
	});
};

export const hallucinatedScene: ExplainerScene = (root, timeline) => {
	const {
		prose,
		flaggedCharacters,
		hallucinated: fraction,
	} = sampleScores("hybrid");
	const flagged = answerOf("hybrid").flagged[0];
	const start = prose.indexOf(flagged);
	const cell = 17.4;
	const perRow = 52;
	timeline.step(
		0,
		"The answer, letter by letter",
		`The answer has ${prose.length} characters. Each one gets a mark or no mark.`,
	);
	const letters = [...prose].map((letter, index) => {
		const x = STAGE_LEFT + (index % perRow) * cell;
		const y = 60 + Math.floor(index / perRow) * 44;
		const item = group(root, x, y);
		const frame = box(item, 0, 0, cell - 1.5, 32, 3, { fill: COLOR.nested });
		text(item, (cell - 1.5) / 2, 21, letter, {
			mono: true,
			size: 14,
			anchor: "middle",
			color: COLOR.strong,
		});
		timeline.show(item, 60 + index * 8, 200);
		return { frame, index };
	});
	timeline.step(
		1800,
		"A detector reads it",
		"A small model reads the passages and the answer, and marks the spans that no passage supports.",
	);
	const rows = Math.ceil(prose.length / perRow);
	for (let row = 0; row < rows; row++) {
		const beam = hidden(group(root, STAGE_LEFT, 60 + row * 44));
		box(beam, 0, -5, 3, 42, 1.5, { fill: MODEL });
		const width = Math.min(perRow, prose.length - row * perRow) * cell;
		const at = 2100 + row * 1700;
		timeline.to(beam, { opacity: [0, 1] }, at, 80);
		timeline.to(
			beam,
			{ x: [STAGE_LEFT, STAGE_LEFT + width] },
			at,
			1600,
			"linear",
		);
		timeline.to(beam, { opacity: [1, 0] }, at + 1600, 100);
	}
	for (const { frame, index } of letters)
		if (index >= start && index < start + flagged.length)
			timeline.to(
				frame,
				{ fill: [COLOR.nested, MADE_UP_TINT] },
				2100 + Math.floor(index / perRow) * 1700 + (index % perRow) * 30,
				160,
			);
	timeline.step(
		5700,
		"Marked against all",
		"The marked characters, side by side with the whole answer. The check allows 10%.",
	);
	stageTitle(root, STAGE_LEFT, 230, "Whole answer");
	box(root, STAGE_LEFT, 244, 912, 16, 8, { fill: COLOR.strongBorder });
	const part = box(root, STAGE_LEFT, 244, 0, 16, 8, { fill: MADE_UP });
	timeline.to(part, { width: [0, 912 * fraction] }, 6000, 900, "out");
	const limit = hidden(group(root, STAGE_LEFT + 91.2, 236));
	box(limit, -1, 0, 2, 32, 1, { fill: COLOR.strong });
	text(limit, 0, 50, "limit 10%", {
		size: 12,
		anchor: "middle",
		color: COLOR.muted,
	});
	timeline.show(limit, 6300);
	timeline.step(
		7600,
		"Hallucinated",
		"Lower is better. The detector is a model too, so it can mark a correct paraphrase.",
	);
	scoreReadout(timeline, root, 7700, {
		formula: "flagged answer characters ÷ answer characters",
		equation: `${flaggedCharacters} ÷ ${prose.length}`,
		score: fraction,
		formatScore: formatPercent,
	});
};
