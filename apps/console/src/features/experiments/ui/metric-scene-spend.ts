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
	counter,
	draw,
	FOUND,
	line,
	MODEL,
	STAGE_LEFT,
	text,
} from "@/shared/ui/explainer/explainer-marks";
import { meanOf, percentileOf } from "../model/answer-check-formulas";
import { SAMPLE_ANSWER_SECONDS } from "../model/answer-check-sample";
import { scoreReadout } from "./metric-scene-parts";

export const latencyScene: ExplainerScene = (root, timeline) => {
	const values = SAMPLE_ANSWER_SECONDS;
	const mean = meanOf(values) ?? 0;
	const tail = percentileOf(values, 0.9);
	const scale = 700 / Math.max(...values);
	const start = 120;
	timeline.step(
		0,
		"Twenty questions, one clock each",
		"The clock starts with the question and stops at the last word. The judge is not in it.",
	);
	values.forEach((value, index) => {
		bar(
			timeline,
			root,
			start,
			34 + index * 15.5,
			700,
			200,
			(value * scale) / 700,
			{ height: 9, color: COLOR.subtle, duration: value * 1500, track: false },
		);
	});
	text(root, STAGE_LEFT, 44, "fastest", { size: 12, color: COLOR.subtle });
	text(root, STAGE_LEFT, 337, "slowest", { size: 12, color: COLOR.subtle });
	const mark = (
		at: number,
		seconds: number,
		name: string,
		color: string,
		y: number,
		anchor: "start" | "end",
	) => {
		draw(
			timeline,
			line(
				root,
				start + seconds * scale,
				26,
				start + seconds * scale,
				346,
				color,
				1.75,
			),
			at,
			600,
		);
		const tag = hidden(
			group(root, start + seconds * scale + (anchor === "end" ? -10 : 10), y),
		);
		text(tag, 0, 0, name, { size: 13, color, weight: 500, anchor });
		text(tag, 0, 18, `${seconds.toFixed(2)} s`, {
			size: 13,
			mono: true,
			color: COLOR.strong,
			anchor,
		});
		timeline.show(tag, at + 400);
	};
	timeline.step(
		4200,
		"The mean",
		"All the times added, then divided by 20. This is Latency on the Scoreboard.",
	);
	mark(4400, mean, "Latency", MODEL, 40, "end");
	timeline.step(
		6600,
		"The slow end",
		"Nine answers in ten finish before this line. The last one in ten waits longer than p90.",
	);
	mark(6800, tail, "Latency p90", ANSWER, 40, "start");
	timeline.step(
		9000,
		"Read both",
		"One slow answer moves the mean a little and p90 a lot. Users remember the slow one.",
	);
	scoreReadout(timeline, root, 9100, {
		formula:
			"mean of the answer times; p90 = the time that 90% of the answers stay within",
		equation: `mean ${mean.toFixed(2)} s, p90 ${tail.toFixed(2)} s`,
		score: mean,
		formatScore: (value) => `${value.toFixed(2)} s`,
	});
};

export const tokensScene: ExplainerScene = (root, timeline) => {
	const calls = [
		{
			name: "Call 1: rewrite the question",
			parts: [
				["rules", 180, COLOR.strongBorder],
				["question", 40, MODEL],
				["completion", 30, ANSWER],
			],
		},
		{
			name: "Call 2: write the answer",
			parts: [
				["rules", 260, COLOR.strongBorder],
				["question", 40, MODEL],
				["5 passages", 1280, FOUND],
				["completion", 170, ANSWER],
			],
		},
	] as const;
	const scale = 0.48;
	let total = 0;
	const additions: { at: number; total: number }[] = [];
	calls.forEach((call, row) => {
		const at = row * 3000;
		timeline.step(
			at,
			row === 0
				? "A pipeline makes model calls"
				: "The answer call is the big one",
			row === 0
				? "This one rewrites the question first. The prompt goes in, the completion comes out."
				: "The passages are most of the prompt. Five more passages would double it.",
		);
		const y = 50 + row * 130;
		timeline.show(
			hidden(
				text(root, STAGE_LEFT, y, call.name, {
					size: 14,
					weight: 500,
					color: COLOR.strong,
				}),
			),
			at + 80,
		);
		let x = STAGE_LEFT;
		call.parts.forEach(([name, count, color], index) => {
			const width = Math.max(14, count * scale);
			const start = at + 400 + index * 460;
			const block = box(root, x, y + 18, 0, 34, 5, { fill: color });
			timeline.to(block, { width: [0, width] }, start, 420, "out");
			const label = hidden(
				group(root, x, y + 72 + (width < 70 ? (index % 2) * 18 : 0)),
			);
			text(label, 0, 0, `${name} ${count.toLocaleString("en-US")}`, {
				size: 12,
				color: COLOR.muted,
			});
			timeline.show(label, start + 200);
			x += width + 4;
			total += count;
			additions.push({ at: start, total });
		});
	});
	timeline.step(
		6000,
		"The judge is not counted",
		"The judge reads the answer later. Its tokens are on the Details tab, never on the contender.",
	);
	const judge = hidden(group(root, STAGE_LEFT, 296));
	box(judge, 0, 0, 380, 30, 6, {
		fill: "none",
		stroke: COLOR.strongBorder,
		"stroke-dasharray": "4 4",
	});
	text(judge, 14, 20, "Judge call: outside this score", {
		size: 13,
		color: COLOR.subtle,
	});
	timeline.show(judge, 6200);
	const sum = text(root, 936, 60, "0", {
		size: 30,
		mono: true,
		anchor: "end",
		color: COLOR.strong,
		weight: 500,
	});
	let previous = 0;
	for (const entry of additions) {
		timeline.to(sum, { count: [previous, entry.total] }, entry.at, 420, "out", {
			format: (value) => Math.round(value).toLocaleString("en-US"),
		});
		previous = entry.total;
	}
	timeline.to(sum, { opacity: [1, 0] }, 7600, 200);
	timeline.step(
		7600,
		"Tokens",
		"Prompt and completion of every call, added. The Scoreboard shows the mean over the answers.",
	);
	scoreReadout(timeline, root, 7700, {
		formula: "mean of (prompt tokens + completion tokens) per answer",
		equation: "(180 + 40 + 30) + (260 + 40 + 1,280 + 170)",
		score: total,
		formatScore: (value) => Math.round(value).toLocaleString("en-US"),
	});
};

export const costScene: ExplainerScene = (root, timeline) => {
	const rows = [
		{
			name: "New prompt tokens",
			count: 1540,
			price: 0.25,
			color: FOUND,
			note: "the question and the passages",
		},
		{
			name: "Cached prompt tokens",
			count: 260,
			price: 0.025,
			color: COLOR.subtle,
			note: "the rules, read again from the cache",
		},
		{
			name: "Completion tokens",
			count: 200,
			price: 2,
			color: ANSWER,
			note: "the answer itself",
		},
	];
	const costs = rows.map(({ count, price }) => (count * price) / 1_000_000);
	const total = costs.reduce((sum, value) => sum + value, 0);
	timeline.step(
		0,
		"Not every token has the same price",
		"A provider charges three rates. The prices here are an example.",
	);
	["", "tokens", "price per 1M", "cost"].forEach((name, index) => {
		text(root, [STAGE_LEFT, 420, 580, 936][index], 40, name, {
			size: 12,
			color: COLOR.subtle,
			anchor: index ? "end" : "start",
		});
	});
	rows.forEach((row, index) => {
		const y = 78 + index * 88;
		const at = 1200 + index * 1700;
		timeline.step(
			at,
			["Reading is cheap", "Repeated text is cheaper", "Writing is expensive"][
				index
			],
			[
				"The prompt is long, but each token costs little.",
				"The rules are the same in every call, so the provider keeps them and charges a tenth.",
				"200 written tokens cost about as much as all the text the model read.",
			][index],
		);
		const line1 = hidden(group(root, 0, y));
		text(line1, STAGE_LEFT, 0, row.name, {
			size: 14,
			color: COLOR.strong,
			weight: 500,
		});
		text(line1, STAGE_LEFT, 18, row.note, { size: 12, color: COLOR.subtle });
		text(line1, 420, 0, row.count.toLocaleString("en-US"), {
			mono: true,
			size: 14,
			anchor: "end",
		});
		text(line1, 580, 0, `$${row.price}`, {
			mono: true,
			size: 14,
			anchor: "end",
		});
		timeline.show(line1, at + 100);
		bar(
			timeline,
			root,
			STAGE_LEFT,
			y + 32,
			912,
			at + 700,
			costs[index] / total,
			{ height: 10, color: row.color },
		);
		counter(
			timeline,
			root,
			936,
			y,
			at + 700,
			costs[index],
			(value) => `$${value.toFixed(6)}`,
			{ size: 14 },
		);
	});
	timeline.step(
		6400,
		"Cost",
		"The three added, for every call of the pipeline. The judge is not in it. The Scoreboard shows the mean.",
	);
	scoreReadout(timeline, root, 6500, {
		formula: "mean of the provider price of every pipeline call per answer",
		equation: costs.map((value) => `$${value.toFixed(6)}`).join(" + "),
		score: total,
		formatScore: (value) => `$${value.toFixed(4)}`,
	});
};
