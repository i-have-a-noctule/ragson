import {
	COLOR,
	type ExplainerScene,
	type ExplainerTimeline,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	caption,
	chip,
	dim,
	dot,
	draw,
	FOUND,
	light,
	line,
	MODEL,
	MODEL_TINT,
	page,
	REST,
	text,
} from "@/shared/ui/explainer/explainer-marks";

interface WalkNode {
	x: number;
	y: number;
	hop: number;
	/** The node that the walk comes from. */
	from?: number;
}

const WALK: readonly WalkNode[] = [
	{ x: 40, y: 64, hop: 0 },
	{ x: 120, y: 40, hop: 1, from: 0 },
	{ x: 120, y: 90, hop: 1, from: 0 },
	{ x: 200, y: 26, hop: 2, from: 1 },
	{ x: 200, y: 64, hop: 2, from: 1 },
	{ x: 200, y: 104, hop: 2, from: 2 },
	{ x: 280, y: 44, hop: 3, from: 4 },
	{ x: 280, y: 90, hop: 3, from: 5 },
];

function walk(
	root: SVGSVGElement,
	timeline: ExplainerTimeline,
	labelOf: (hop: number) => string,
	{
		lastHop = 3,
		opacities,
	}: { lastHop?: number; opacities?: readonly number[] } = {},
) {
	for (const { x, y, hop, from } of WALK) {
		if (from === undefined) continue;
		const start = WALK[from];
		const link = line(root, start.x + 9, start.y, x - 9, y);
		if (hop <= lastHop) draw(timeline, link, 300 + (hop - 1) * 700, 350);
		else dim(timeline, link, 0, 0.35, 1);
	}
	for (const { x, y, hop } of WALK) {
		const mark = dot(root, x, y, 8, REST);
		if (hop > lastHop) continue;
		const at = hop * 700;
		const color = hop === 0 ? MODEL : FOUND;
		timeline.to(mark.circle, { fill: [REST, color] }, at, 300, "out");
		if (opacities)
			timeline.to(mark.node, { opacity: [1, opacities[hop]] }, at + 300, 300);
		const isFirstOfHop = WALK.find((each) => each.hop === hop)?.y === y;
		if (isFirstOfHop)
			timeline.show(
				hidden(
					text(root, x, y - 13, labelOf(hop), {
						size: 11,
						mono: true,
						anchor: "middle",
						color,
					}),
				),
				at + 200,
			);
	}
}

/** The walk leaves the seed and stops at the last hop it may take. */
export const graphHopsLoop: ExplainerScene = (root, timeline) => {
	walk(root, timeline, (hop) => (hop === 0 ? "seed" : `hop ${hop}`), {
		lastHop: 2,
	});
	draw(timeline, line(root, 246, 8, 246, 114, COLOR.strong, 1.5), 1900, 300);
	caption(root, timeline, "2 hops: the last two are never reached", 2200);
};

/** Each hop keeps half of the score, so far passages rank low. */
export const hopDecayLoop: ExplainerScene = (root, timeline) => {
	const scores = [0.8, 0.4, 0.2, 0.1];
	walk(root, timeline, (hop) => scores[hop].toFixed(1), {
		opacities: [1, 0.8, 0.55, 0.35],
	});
	caption(root, timeline, "decay 0.5: each hop keeps half of the score", 2800);
};

/** A high damping walks far from the facts of the question; a low one stays near. */
export const dampingLoop: ExplainerScene = (root, timeline) => {
	const shares = [
		["low", [0.7, 0.2, 0.07, 0.03]],
		["high", [0.34, 0.27, 0.22, 0.17]],
	] as const;
	shares.forEach(([name, stops], row) => {
		const y = 34 + row * 52;
		text(root, 12, y + 4, name, { color: COLOR.strong });
		stops.forEach((share, index) => {
			const x = 84 + index * 64;
			if (index)
				draw(
					timeline,
					line(root, x - 50, y, x - 14, y),
					300 + row * 1000 + index * 180,
					200,
				);
			const mark = dot(root, x, y, 0, index === 0 ? MODEL : FOUND);
			timeline.to(
				mark.circle,
				{ r: [0, 5 + share * 13] },
				300 + row * 1000 + index * 180,
				400,
				"out",
			);
		});
	});
	text(root, 84, 114, "the fact", {
		size: 11,
		anchor: "middle",
		color: COLOR.subtle,
	});
	text(root, 276, 114, "far away", {
		size: 11,
		anchor: "middle",
		color: COLOR.subtle,
	});
	caption(root, timeline, "how much weight gets to far documents", 2200);
};

const FACTS: readonly [string, boolean][] = [
	["leave is requested in Nest", true],
	["Nest is a web app", false],
	["leave needs a manager", true],
];

/** The nearest facts become the places where the walk starts. */
export const linkedFactsLoop: ExplainerScene = (root, timeline) => {
	text(root, 12, 16, "question", { size: 11, color: MODEL });
	const question = dot(root, 34, 62, 9, MODEL);
	timeline.show(question.node, 60);
	FACTS.forEach(([fact], index) => {
		const at = 500 + index * 450;
		const target = chip(root, 96, 14 + index * 34, fact, 11);
		draw(timeline, line(root, 44, 62, 94, 25 + index * 34, MODEL), at, 300);
		timeline.show(target.node, at + 200);
		light(timeline, target, at + 350);
	});
	caption(root, timeline, "3 facts, so the walk starts at 3 places", 2100);
};

/** A model reads the facts and drops the ones that do not help. */
export const factFilterLoop: ExplainerScene = (root, timeline) => {
	FACTS.forEach(([fact, helps], index) => {
		const y = 12 + index * 34;
		const at = 600 + index * 450;
		const target = chip(root, 12, y, fact, 11);
		timeline.show(target.node, 60 + index * 80);
		const verdict = hidden(
			text(root, 222, y + 15, helps ? "keep" : "drop", {
				color: helps ? MODEL : COLOR.subtle,
			}),
		);
		timeline.show(verdict, at);
		if (helps) light(timeline, target, at, MODEL, MODEL_TINT);
		else dim(timeline, target.node, at + 100, 0.35);
	});
	caption(root, timeline, "one model call reads them before the walk", 2100);
};

/** Passages of the vector search can start the walk beside the facts. */
export const passageSeedLoop: ExplainerScene = (root, timeline) => {
	const goal = dot(root, 226, 60, 10, REST);
	const seeds: [string, number, string][] = [
		["facts", 30, MODEL],
		["passages", 90, FOUND],
	];
	seeds.forEach(([name, y, color], index) => {
		text(root, 12, y + 4, name, { color: COLOR.strong });
		if (index === 0) timeline.show(dot(root, 96, y, 8, color).node, 200);
		else timeline.show(page(root, 86, y - 12, 20, 24, color, 3).node, 900);
		draw(
			timeline,
			line(root, 110, y, 215, 60, color, index === 0 ? 3 : 1.25),
			500 + index * 700,
			500,
		);
	});
	timeline.to(goal.circle, { fill: [REST, FOUND] }, 1600, 300);
	text(root, 244, 64, "the walk", { color: COLOR.muted });
	caption(root, timeline, "at 0, only the facts start it", 2000);
};
