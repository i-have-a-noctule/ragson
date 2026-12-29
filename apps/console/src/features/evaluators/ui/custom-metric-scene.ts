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
	caption,
	chip,
	counter,
	draw,
	light,
	line,
	MODEL,
	node,
	pulse,
	REST,
	text,
} from "@/shared/ui/explainer/explainer-marks";

export const customMetricScene: ExplainerScene = (root, timeline) => {
	text(root, 12, 26, "Is", { color: COLOR.strong });
	const slot = chip(root, 28, 11, "{{answer}}");
	light(
		timeline,
		slot,
		300,
		MODEL,
		"color-mix(in srgb, var(--accent-brand) 20%, var(--surface-nested))",
	);
	text(root, 120, 26, "concise?", { color: COLOR.strong });
	const value = hidden(group(root, 28, 46));
	box(value, 0, 0, 176, 22, 5, { fill: REST });
	text(value, 8, 15, "26 vacation days per year", { color: ANSWER });
	timeline.show(value, 800);
	timeline.to(value, { y: [58, 46] }, 800, 400, "out");
	draw(timeline, line(root, 70, 46, 70, 33, ANSWER), 1100, 250);
	const model = node(root, 12, 84, 92, 30, "Decision model", MODEL, 11);
	pulse(timeline, model.frame, 1500);
	text(root, 120, 95, "Pass", { color: COLOR.strong });
	bar(timeline, root, 152, 88, 156, 1900, 0.94, { color: MODEL });
	text(root, 120, 112, "Fail", { color: COLOR.subtle });
	bar(timeline, root, 152, 105, 156, 1900, 0.06, { color: COLOR.subtle });
	caption(root, timeline, "your own yes or no question", 2300);
	counter(timeline, root, 308, 140, 2100, 0.94, formatPercent, { size: 20 });
};
