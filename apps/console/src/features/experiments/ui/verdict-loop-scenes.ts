import { formatPercent } from "@/shared/lib/format";
import {
	box,
	COLOR,
	type ExplainerScene,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	caption,
	counter,
	dim,
	dot,
	draw,
	line,
	MODEL,
	REST,
	text,
} from "@/shared/ui/explainer/explainer-marks";
import { winRateOf } from "../model/metric-explainer-sample";

export const winnerLoop: ExplainerScene = (root, timeline) => {
	const results = [1, 1, 0, 1, 0.5, 1, 0, 1, 1, 0];
	results.forEach((result, index) => {
		const x = 22 + index * 30;
		const mark = dot(root, x, 48, 7, REST);
		const color =
			result === 1 ? MODEL : result === 0.5 ? COLOR.strongBorder : COLOR.subtle;
		timeline.to(mark.circle, { fill: [REST, color] }, 300 + index * 140, 180);
		timeline.to(
			mark.node,
			{ y: [48, result === 1 ? 24 : result === 0.5 ? 48 : 72] },
			300 + index * 140,
			300,
			"out",
		);
	});
	text(root, 12, 100, "up: this contender wins the question", {
		size: 11,
		color: COLOR.subtle,
	});
	timeline.show(
		hidden(text(root, 12, 138, "(6 + half of 1) ÷ 10", { color: COLOR.muted })),
		2100,
	);
	counter(
		timeline,
		root,
		308,
		138,
		2200,
		winRateOf({ wins: 6, even: 1, losses: 3 }),
		formatPercent,
	);
};

export const tooCloseLoop: ExplainerScene = (root, timeline) => {
	const spans: [string, number, number, number][] = [
		["◆", 128, 250, 194],
		["■", 104, 230, 172],
	];
	const shared = box(root, 128, 14, 102, 74, 0, {
		fill: "color-mix(in srgb, var(--accent-brand) 16%, transparent)",
	});
	hidden(shared);
	spans.forEach(([mark, low, high, middle], index) => {
		const y = 34 + index * 34;
		text(root, 12, y + 4, mark, { color: COLOR.strong });
		draw(
			timeline,
			line(root, low, y, high, y, COLOR.body, 3),
			300 + index * 400,
			500,
		);
		timeline.show(
			dot(root, middle, y, 6, COLOR.strong).node,
			600 + index * 400,
		);
	});
	timeline.show(shared, 1500, 500);
	timeline.show(
		hidden(
			text(root, 179, 104, "shared range", {
				size: 11,
				anchor: "middle",
				color: MODEL,
			}),
		),
		1700,
	);
	caption(root, timeline, "the ranges overlap: no winner", 2000);
};

export const confidenceIntervalLoop: ExplainerScene = (root, timeline) => {
	const counts = [1, 2, 4, 7, 9, 8, 5, 3, 1];
	let step = 0;
	counts.forEach((count, column) => {
		for (let index = 0; index < count; index++) {
			const mark = dot(
				root,
				70 + column * 22,
				98 - index * 9.5,
				3.8,
				column === 0 || column === 8 ? COLOR.subtle : MODEL,
			);
			const at = 100 + ((step * 17) % 40) * 38;
			timeline.to(mark.node, { y: [-10, 98 - index * 9.5] }, at, 420, "in");
			step++;
		}
	});
	line(root, 40, 106, 280, 106).style.strokeDashoffset = "0";
	draw(timeline, line(root, 82, 114, 236, 114, COLOR.strong, 3), 2100, 500);
	timeline.show(
		hidden(
			text(root, 308, 118, "95%", {
				anchor: "end",
				mono: true,
				color: COLOR.strong,
			}),
		),
		2400,
	);
	caption(root, timeline, "draw the 40 answers again, 1,000 times", 2400);
};

export const priceOfQualityLoop: ExplainerScene = (root, timeline) => {
	line(root, 24, 8, 24, 112).style.strokeDashoffset = "0";
	line(root, 24, 112, 250, 112).style.strokeDashoffset = "0";
	text(root, 256, 116, "cost", { size: 11, color: COLOR.subtle });
	text(root, 30, 14, "quality", { size: 11, color: COLOR.subtle });
	const points: [number, number, boolean][] = [
		[48, 92, true],
		[92, 60, true],
		[138, 80, false],
		[214, 38, true],
	];
	draw(timeline, line(root, 48, 92, 92, 60, MODEL, 1.75), 1200, 420);
	draw(timeline, line(root, 92, 60, 214, 38, MODEL, 1.75), 1600, 520);
	points.forEach(([x, y, isWorth], index) => {
		const mark = dot(root, x, y, 6, COLOR.body);
		timeline.show(mark.node, 200 + index * 160);
		if (isWorth)
			timeline.to(
				mark.circle,
				{ fill: [COLOR.body, MODEL] },
				1200 + index * 200,
				220,
			);
		else dim(timeline, mark.node, 2000, 0.4);
	});
	timeline.show(
		hidden(
			text(root, 148, 90, "costs more, answers worse", {
				size: 11,
				color: COLOR.muted,
			}),
		),
		2100,
	);
	caption(root, timeline, "the line holds the ones worth their price", 2300);
};
