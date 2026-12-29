import { formatScore } from "@/shared/lib/format";
import {
	box,
	COLOR,
	type ExplainerScene,
	type ExplainerTimeline,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	ANSWER,
	bar,
	chip,
	counter,
	draw,
	FOUND,
	flow,
	formatWhole,
	light,
	line,
	MODEL,
	MODEL_TINT,
	node,
	page,
	pulse,
	REPEATED,
	REPEATED_TINT,
	text,
} from "@/shared/ui/explainer/explainer-marks";
import { meanOf, percentileOf } from "../model/answer-check-formulas";

const LATENCIES = [2.1, 2.2, 2.3, 2.4, 2.4, 2.5, 2.6, 2.8, 3.1, 5.6];

const latencyLoop =
	({ value, note }: { value: number; note: string }): ExplainerScene =>
	(root, timeline) => {
		const scale = 40;
		LATENCIES.forEach((seconds, index) => {
			const slow = index === 9;
			bar(
				timeline,
				root,
				12,
				8 + index * 9.6,
				236,
				100 + index * 60,
				(seconds * scale) / 236,
				{
					color: slow ? COLOR.strong : COLOR.subtle,
					duration: seconds * 260,
					track: false,
					height: 5,
				},
			);
		});
		const mark = line(
			root,
			12 + value * scale,
			2,
			12 + value * scale,
			108,
			MODEL,
			1.5,
		);
		draw(timeline, mark, 1700, 500);
		timeline.show(
			hidden(text(root, 12, 138, note, { color: COLOR.muted })),
			2100,
		);
		counter(
			timeline,
			root,
			308,
			138,
			2200,
			value,
			(seconds) => `${seconds.toFixed(1)} s`,
		);
	};

export const latencyLoops = {
	mean: latencyLoop({
		value: meanOf(LATENCIES) ?? 0,
		note: "mean of all the answers",
	}),
	p50: latencyLoop({
		value: percentileOf(LATENCIES, 0.5),
		note: "half of the answers are faster",
	}),
	p90: latencyLoop({
		value: percentileOf(LATENCIES, 0.9),
		note: "9 of 10 answers are faster",
	}),
	p99: latencyLoop({
		value: percentileOf(LATENCIES, 0.99),
		note: "99 of 100 answers are faster",
	}),
} as const satisfies Record<string, ExplainerScene>;

export const tokensLoop: ExplainerScene = (root, timeline) => {
	const parts: [string, number, string][] = [
		["rules", 34, COLOR.strongBorder],
		["question", 20, MODEL],
		["passages", 150, FOUND],
		["answer", 28, ANSWER],
	];
	let x = 12;
	let at = 200;
	parts.forEach(([name, width, color], index) => {
		const block = box(root, x, 40, 0, 26, 4, { fill: color });
		timeline.to(block, { width: [0, width] }, at, 420, "out");
		const caption = hidden(
			text(root, x + (index === 3 ? width : 0), index % 2 ? 84 : 32, name, {
				size: 11,
				color: COLOR.muted,
				anchor: index === 3 ? "end" : "start",
			}),
		);
		timeline.show(caption, at + 200);
		x += width + 3;
		at += 480;
	});
	timeline.show(
		hidden(
			text(root, 12, 112, "prompt, then answer", {
				size: 11,
				color: COLOR.subtle,
			}),
		),
		900,
	);
	timeline.show(
		hidden(
			text(root, 12, 138, "1,800 + 200, every call added", {
				color: COLOR.muted,
			}),
		),
		2100,
	);
	counter(timeline, root, 308, 138, 2200, 2000, (value) =>
		Math.round(value).toLocaleString("en-US"),
	);
};

export const costLoop: ExplainerScene = (root, timeline) => {
	const rows: [string, string, number, string][] = [
		["Prompt", "1,800 × $0.25", (1800 * 0.25) / 1_000_000, FOUND],
		["Answer", "200 × $2.00", (200 * 2) / 1_000_000, ANSWER],
	];
	const total = rows.reduce((sum, [, , price]) => sum + price, 0);
	rows.forEach(([name, sum, price, color], index) => {
		const y = 26 + index * 40;
		text(root, 12, y, name, { color: COLOR.strong });
		text(root, 250, y, sum, {
			mono: true,
			anchor: "end",
			color: COLOR.muted,
			size: 11,
		});
		bar(timeline, root, 12, y + 8, 238, 300 + index * 700, price / total, {
			color,
		});
	});
	text(root, 308, 26, "per 1M", {
		anchor: "end",
		size: 11,
		color: COLOR.subtle,
	});
	timeline.show(
		hidden(text(root, 12, 138, "tokens × price", { color: COLOR.muted })),
		1700,
	);
	counter(
		timeline,
		root,
		308,
		138,
		1900,
		total,
		(value) => `$${value.toFixed(5)}`,
		{ size: 22 },
	);
};

const agentLoop = (
	root: SVGSVGElement,
	timeline: ExplainerTimeline,
	tools: readonly string[],
	duplicateAt = -1,
) => {
	const model = node(root, 12, 40, 58, 36, "Agent");
	tools.forEach((name, index) => {
		const at = 300 + index * 700;
		const y = 12 + index * 32;
		const path = flow(root, 70, 58, 116, y + 11, MODEL);
		pulse(timeline, model.frame, at - 150);
		draw(timeline, path, at, 300);
		const call = chip(root, 116, y, name, 11);
		timeline.show(call.node, at + 200);
		light(
			timeline,
			call,
			at + 300,
			index === duplicateAt ? REPEATED : MODEL,
			index === duplicateAt ? REPEATED_TINT : MODEL_TINT,
		);
	});
};

export const toolCallsLoop: ExplainerScene = (root, timeline) => {
	agentLoop(root, timeline, ["search", "search", "read_concept"]);
	timeline.show(
		hidden(
			text(root, 12, 138, "each call adds time and tokens", {
				color: COLOR.muted,
			}),
		),
		2500,
	);
	const count = hidden(
		text(root, 308, 138, "0", {
			size: 26,
			anchor: "end",
			mono: true,
			weight: 500,
			color: COLOR.strong,
		}),
	);
	timeline.show(count, 200);
	for (const step of [1, 2, 3])
		timeline.to(
			count,
			{ text: [null, String(step)] },
			500 + (step - 1) * 700,
			1,
		);
};

export const duplicateSearchesLoop: ExplainerScene = (root, timeline) => {
	agentLoop(
		root,
		timeline,
		["unused vacation days", "the unused days of vacation"],
		1,
	);
	timeline.show(
		hidden(
			text(root, 116, 92, "same words: days, unused, vacation", {
				size: 11,
				color: REPEATED,
			}),
		),
		1900,
	);
	timeline.show(
		hidden(
			text(root, 12, 138, "a search it already did", { color: COLOR.muted }),
		),
		2200,
	);
	counter(timeline, root, 308, 138, 2300, 1, formatWhole);
};

export const evidencePathLoop: ExplainerScene = (root, timeline) => {
	const files = ["leave.md", "pay.md", "card.md", "trip.md"];
	files.forEach((name, index) => {
		const y = 8 + index * 28;
		const cited = chip(root, 12, y, name, 11, 20);
		const isRead = index !== 2;
		if (isRead) {
			draw(
				timeline,
				flow(root, cited.width + 12, y + 10, 200, y + 10),
				500 + index * 300,
				350,
			);
			const open = page(root, 204, y - 1, 26, 22, FOUND, 3);
			timeline.show(open.node, 750 + index * 300);
			light(timeline, cited, 800 + index * 300);
		}
		const note = hidden(
			text(
				root,
				isRead ? 240 : 112,
				y + 14,
				isRead ? "read" : "seen in search only",
				{ size: 11, color: isRead ? FOUND : COLOR.subtle },
			),
		);
		timeline.show(note, 850 + index * 300);
	});
	timeline.show(
		hidden(
			text(root, 12, 140, "3 of 4 cited files were opened", {
				color: COLOR.muted,
			}),
		),
		2100,
	);
	counter(timeline, root, 308, 140, 2200, 0.75, formatScore, { size: 24 });
};
