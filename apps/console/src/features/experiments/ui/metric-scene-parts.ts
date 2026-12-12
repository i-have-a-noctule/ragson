import {
	COLOR,
	type ExplainerTimeline,
	group,
	hidden,
	label,
} from "@/shared/ui/explainer/explainer-drawing";

const READOUT_LEFT = 24;
const READOUT_RIGHT = 936;
const FORMULA_Y = 404;
const EQUATION_Y = 434;
const SCORE_Y = 440;
const READOUT_COUNT_MS = 900;

export interface ScoreReadout {
	formula: string;
	equation: string;
	score: number;
	formatScore: (score: number) => string;
}

/** The formula, the worked equation and the final score along the bottom of a metric scene. */
export function scoreReadout(
	timeline: ExplainerTimeline,
	parent: Element,
	at: number,
	readout: ScoreReadout,
) {
	const node = hidden(group(parent));
	label(node, READOUT_LEFT, FORMULA_Y, readout.formula, "diagram-mono-sm");
	label(node, READOUT_LEFT, EQUATION_Y, readout.equation, "diagram-mono", {
		style: `fill:${COLOR.strong}`,
	});
	const score = label(node, READOUT_RIGHT, SCORE_Y, "", "diagram-display", {
		"text-anchor": "end",
	});
	timeline.show(node, at, 450, 6);
	timeline.to(
		score,
		{ count: [0, readout.score] },
		at + 200,
		READOUT_COUNT_MS,
		"out",
		{ format: readout.formatScore },
	);
}

export const captionOf = (text: string) => text.toUpperCase();
