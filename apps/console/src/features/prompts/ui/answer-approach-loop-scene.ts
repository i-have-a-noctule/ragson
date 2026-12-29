import {
	COLOR,
	type ExplainerScene,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	ANSWER,
	caption,
	chips,
	draw,
	light,
	line,
	MODEL,
	MODEL_TINT,
	text,
} from "@/shared/ui/explainer/explainer-marks";

export const answerApproachLoop: ExplainerScene = (root, timeline) => {
	const rows: [string, readonly string[]][] = [
		["Direct", ["answer"]],
		["Quote first", ["copy quotes", "answer"]],
		["Reason first", ["pick evidence", "answer"]],
	];
	rows.forEach(([name, steps], row) => {
		const y = 10 + row * 35;
		text(root, 12, y + 16, name, { color: COLOR.strong });
		chips(root, 96, y, steps, { gap: 22 }).forEach((step, index) => {
			const at = 300 + row * 500 + index * 420;
			if (index)
				draw(
					timeline,
					line(root, step.x - 18, y + 11, step.x - 4, y + 11, MODEL),
					at - 160,
					200,
				);
			timeline.show(step.node, at);
			light(
				timeline,
				step,
				at + 200,
				step.word === "answer" ? ANSWER : MODEL,
				step.word === "answer"
					? "color-mix(in srgb, var(--accent-action) 14%, var(--surface-nested))"
					: MODEL_TINT,
			);
		});
	});
	caption(root, timeline, "what the model does before it writes", 2100);
};
