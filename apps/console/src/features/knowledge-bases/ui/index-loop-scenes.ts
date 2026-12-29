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
	draw,
	FOUND,
	flow,
	light,
	line,
	MODEL,
	page,
	text,
} from "@/shared/ui/explainer/explainer-marks";

export const documentParserLoop: ExplainerScene = (root, timeline) => {
	const scan = group(root, 12, 10);
	box(scan, 0, 0, 92, 104, 4, {
		fill: COLOR.nested,
		stroke: COLOR.strongBorder,
	});
	const tilt = group(scan, 8, 6);
	for (let index = 0; index < 4; index++)
		box(tilt, index * 1.2, 4 + index * 9, 66 - (index % 2) * 14, 4, 1, {
			fill: COLOR.subtle,
			transform: "rotate(-1.6)",
		});
	for (let index = 0; index < 9; index++)
		box(tilt, (index % 3) * 25, 50 + Math.floor(index / 3) * 14, 23, 12, 1, {
			fill: "none",
			stroke: COLOR.subtle,
		});
	const beam = box(scan, 0, 0, 92, 2, 1, { fill: MODEL });
	const sweep = group(scan);
	sweep.appendChild(beam);
	timeline.to(sweep, { y: [2, 102] }, 300, 1500, "inOut");
	draw(timeline, flow(root, 104, 62, 148, 62, MODEL), 900, 400);
	[
		"# Travel policy",
		"Hotels have a cap.",
		"| City | Cap |",
		"| Lisbon | €160 |",
	].forEach((row, index) => {
		const output = text(root, 156, 34 + index * 22, "", {
			mono: true,
			size: 12,
			color: index ? COLOR.body : COLOR.strong,
		});
		timeline.to(output, { type: [0, 1] }, 700 + index * 420, 380, "linear", {
			full: row,
		});
	});
	caption(root, timeline, "a picture of a page becomes text", 2500);
};

export const vectorSizeLoop: ExplainerScene = (root, timeline) => {
	const heights = [30, 24, 34, 19, 14, 16, 9, 11, 6, 7, 4, 5, 3, 4];
	heights.forEach((height, index) => {
		const isKept = index < 6;
		const column = group(root, 14 + index * 15, 62);
		const mark = box(column, 0, -height / 2, 10, height, 3, {
			fill: isKept ? MODEL : COLOR.strongBorder,
		});
		timeline.show(column, 40 + index * 45, 200);
		if (isKept) timeline.to(column, { scale: [1, 1.16] }, 1900, 400, "out");
		else {
			timeline.to(column, { y: [62, 92] }, 1300 + index * 30, 500, "in");
			timeline.to(column, { opacity: [1, 0] }, 1400 + index * 30, 400);
			timeline.to(
				mark,
				{ fill: [COLOR.strongBorder, COLOR.subtle] },
				1200,
				100,
			);
		}
	});
	draw(timeline, line(root, 101, 32, 101, 92, ANSWER, 1.5), 900, 300);
	const size = text(root, 308, 60, "1,536", {
		size: 22,
		anchor: "end",
		mono: true,
		weight: 500,
		color: COLOR.strong,
	});
	timeline.to(size, { count: [1536, 512] }, 1500, 700, "out", {
		format: (value) => Math.round(value).toLocaleString("en-US"),
	});
	text(root, 308, 78, "numbers", {
		anchor: "end",
		size: 11,
		color: COLOR.subtle,
	});
	caption(
		root,
		timeline,
		"keep the first numbers, scale back to length 1",
		2200,
	);
};

export const vectorFormatLoop: ExplainerScene = (root, timeline) => {
	const rows: [string, string, number][] = [
		["float32", "0.1834", 1],
		["int8", "23", 0.25],
		["binary", "1", 1 / 32],
	];
	rows.forEach(([name, value, share], index) => {
		const y = 10 + index * 36;
		const at = 200 + index * 700;
		timeline.show(
			hidden(text(root, 12, y + 15, name, { mono: true, color: COLOR.strong })),
			at,
		);
		const cell = chip(root, 74, y, value, 12);
		timeline.show(cell.node, at + 100);
		bar(timeline, root, 140, y + 7, 120, at + 200, share, {
			color: MODEL,
			height: 8,
		});
		timeline.show(
			hidden(
				text(root, 308, y + 15, ["100%", "25%", "3%"][index], {
					anchor: "end",
					mono: true,
					color: COLOR.muted,
				}),
			),
			at + 400,
		);
	});
	caption(root, timeline, "memory for one number of the vector", 2400);
};

export const entityGraphLoop: ExplainerScene = (root, timeline) => {
	const sheet = page(root, 12, 34, 40, 50, COLOR.subtle, 5);
	timeline.show(sheet.node, 40);
	const names: [string, number, number][] = [
		["Nest", 150, 24],
		["leave", 250, 44],
		["manager", 150, 92],
	];
	draw(timeline, line(root, 168, 32, 232, 42, FOUND), 1100, 350);
	draw(timeline, line(root, 168, 88, 236, 52, FOUND), 1400, 350);
	timeline.show(
		hidden(
			text(root, 200, 28, "records", {
				size: 11,
				anchor: "middle",
				color: FOUND,
			}),
		),
		1300,
	);
	timeline.show(
		hidden(
			text(root, 222, 78, "approves", {
				size: 11,
				anchor: "start",
				color: FOUND,
			}),
		),
		1600,
	);
	for (const [index, [name, x, y]] of names.entries()) {
		draw(
			timeline,
			flow(root, 52, 58, x - 26, y, COLOR.strongBorder),
			200 + index * 200,
			300,
		);
		const entity = chip(root, x - 26, y - 11, name, 11);
		timeline.show(entity.node, 450 + index * 200);
		light(timeline, entity, 700 + index * 200);
	}
	const twin = chip(root, 206, 100, "line manager", 11, 20);
	timeline.show(twin.node, 1900);
	const same = line(root, 186, 98, 206, 107, COLOR.strong);
	draw(timeline, same, 2100, 300);
	caption(root, timeline, "names, then facts, then similar names joined", 2300);
};
