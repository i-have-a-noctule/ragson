import {
	box,
	COLOR,
	type ExplainerScene,
	group,
	hidden,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	bar,
	caption,
	chip,
	FOUND,
	light,
	MODEL,
	MODEL_TINT,
	REST,
	text,
} from "@/shared/ui/explainer/explainer-marks";

/** Three copies of one contender, where only one setting is different. */
export const sweepLoop: ExplainerScene = (root, timeline) => {
	const heights = [44, 82, 60];
	["4", "8", "16"].forEach((value, index) => {
		const x = 12 + index * 76;
		const at = 200 + index * 350;
		const copy = group(root, x, 10);
		for (const row of [0, 2]) box(copy, 0, row * 24, 62, 18, 4, { fill: REST });
		const changed = chip(copy, 0, 24, value.padStart(2, " "), 12, 18);
		changed.frame.setAttribute("width", "62");
		changed.text.setAttribute("x", "31");
		timeline.show(copy, at);
		light(timeline, changed, at + 250, MODEL, MODEL_TINT);
		const column = group(root, 244 + index * 23, 106);
		const fill = box(column, 0, -heights[index], 16, heights[index], 3, {
			fill: index === 1 ? MODEL : COLOR.subtle,
		});
		timeline.show(hidden(fill), 1500 + index * 200, 260);
	});
	text(root, 12, 98, "only this setting changes", {
		size: 11,
		color: COLOR.subtle,
	});
	caption(root, timeline, "so the difference comes from that setting", 2300);
};

/** Six runs in two lanes: a new one starts when a lane is free. */
export const parallelRunsLoop: ExplainerScene = (root, timeline) => {
	const lanes: readonly (readonly [string, number, number])[][] = [
		[
			["1", 0, 70],
			["3", 74, 54],
			["6", 132, 80],
		],
		[
			["2", 0, 96],
			["4", 100, 40],
			["5", 144, 62],
		],
	];
	lanes.forEach((runs, lane) => {
		const y = 22 + lane * 44;
		text(root, 12, y + 17, `slot ${lane + 1}`, { color: COLOR.muted });
		box(root, 66, y, 242, 26, 5, { fill: REST });
		for (const [name, start, width] of runs) {
			const at = 200 + start * 8;
			bar(timeline, root, 66 + start, y, width, at, 1, {
				height: 26,
				track: false,
				color: "color-mix(in srgb, var(--accent-diagram) 45%, transparent)",
				duration: width * 8,
			});
			timeline.show(
				hidden(
					text(root, 66 + start + width / 2, y + 17, name, {
						anchor: "middle",
						mono: true,
						color: COLOR.strong,
					}),
				),
				at + 100,
				200,
			);
		}
	});
	text(root, 308, 112, "time", { size: 11, anchor: "end", color: FOUND });
	caption(root, timeline, "a run waits until a slot is free", 2100);
};
