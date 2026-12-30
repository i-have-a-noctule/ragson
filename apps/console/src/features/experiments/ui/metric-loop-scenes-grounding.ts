import { formatPercent, formatScore } from "@/shared/lib/format";
import {
	box,
	COLOR,
	type ExplainerScene,
	group,
	hidden,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import {
	bar,
	chip,
	chips,
	counter,
	dot,
	draw,
	drop,
	FOUND,
	flow,
	formatWhole,
	light,
	line,
	MADE_UP,
	MADE_UP_TINT,
	MODEL,
	MODEL_TINT,
	page,
	REST,
	text,
} from "@/shared/ui/explainer/explainer-marks";

export const passedChecksLoop: ExplainerScene = (root, timeline) => {
	const gates = [104, 166, 228];
	for (const [index, x] of gates.entries()) {
		line(root, x, 14, x, 104, COLOR.strongBorder, 2).style.strokeDashoffset =
			"0";
		text(root, x, 120, ["figures", "made up", "near"][index], {
			anchor: "middle",
			size: 11,
			color: COLOR.subtle,
		});
	}
	const stops = new Map([
		[3, 0],
		[6, 1],
	]);
	for (let index = 0; index < 10; index++) {
		const y = 24 + (index % 5) * 17;
		const start = 100 + index * 120;
		const mark = dot(root, 24, y, 5, COLOR.body);
		const stop = stops.get(index);
		const end =
			stop === undefined ? 268 + (index > 4 ? 14 : 0) : gates[stop] - 9;
		timeline.to(
			mark.node,
			{ x: [24 + (index > 4 ? 16 : 0), end] },
			start,
			stop === undefined ? 1300 : 600 + stop * 300,
			"inOut",
		);
		timeline.to(
			mark.circle,
			{ fill: [COLOR.body, stop === undefined ? MODEL : MADE_UP] },
			start + (stop === undefined ? 1000 : 600),
			250,
		);
	}
	timeline.show(
		hidden(
			text(root, 12, 142, "8 of 10 pass all three", { color: COLOR.muted }),
		),
		2600,
	);
	counter(timeline, root, 308, 144, 2700, 0.8, formatPercent, { size: 22 });
};

export const unsupportedFiguresLoop: ExplainerScene = (root, timeline) => {
	text(root, 12, 30, "You get", { color: COLOR.strong });
	const first = chip(root, 60, 15, "26");
	text(root, 96, 30, "days, from", { color: COLOR.strong });
	const second = chip(root, 160, 15, "2023");
	const sheet = page(root, 24, 74, 92, 40, FOUND, 3);
	timeline.show(sheet.node, 60);
	const known = chip(root, 50, 82, "26");
	light(timeline, first, 800);
	light(timeline, known, 1000);
	draw(timeline, drop(root, 72, 37, 64, 82), 700, 400);
	draw(timeline, drop(root, 183, 37, 183, 82, COLOR.subtle), 1500, 400);
	const none = hidden(
		text(root, 183, 98, "in no passage", { anchor: "middle", color: MADE_UP }),
	);
	timeline.show(none, 1850);
	light(timeline, second, 1850, MADE_UP, MADE_UP_TINT);
	timeline.show(
		hidden(
			text(root, 12, 140, "numbers and names from nowhere", {
				color: COLOR.muted,
			}),
		),
		2300,
	);
	counter(timeline, root, 308, 138, 2300, 1, formatWhole);
};

export const hallucinatedLoop: ExplainerScene = (root, timeline) => {
	const lines = [
		[120, 60, 80],
		[96, 130],
		[70, 100, 40],
	];
	const allCharacters = lines.flat().reduce((sum, width) => sum + width, 0);
	const flaggedShare = lines[1][1] / allCharacters;
	lines.forEach((spans, row) => {
		let x = 12;
		spans.forEach((width, index) => {
			const span = box(root, x, 18 + row * 24, width, 9, 4.5, {
				fill: COLOR.strongBorder,
			});
			if (row === 1 && index === 1)
				timeline.to(
					span,
					{ fill: [COLOR.strongBorder, MADE_UP] },
					1350,
					260,
					"out",
				);
			x += width + 6;
		});
	});
	const scan = group(root, 12, 0);
	box(scan, 0, 8, 2, 76, 1, { fill: MODEL });
	box(scan, -26, 8, 26, 76, 0, {
		fill: "color-mix(in srgb, var(--accent-brand) 12%, transparent)",
	});
	timeline.to(scan, { x: [12, 306] }, 300, 1700, "linear");
	timeline.to(scan, { opacity: [1, 0] }, 2000, 200);
	timeline.show(
		hidden(
			text(root, 12, 112, "flagged ÷ all characters", { color: COLOR.muted }),
		),
		2100,
	);
	box(root, 12, 124, 180, 8, 4, { fill: COLOR.strongBorder });
	const part = box(root, 12, 124, 0, 8, 4, { fill: MADE_UP });
	timeline.to(part, { width: [0, 180 * flaggedShare] }, 2200, 500, "out");
	counter(timeline, root, 308, 138, 2300, flaggedShare, formatPercent);
};

export const citationsOutsideLoop: ExplainerScene = (root, timeline) => {
	text(root, 12, 16, "Answer cites", { size: 11, color: COLOR.subtle });
	text(root, 308, 16, "Search sent", {
		size: 11,
		color: COLOR.subtle,
		anchor: "end",
	});
	const cited = [
		chip(root, 12, 26, "leave.md"),
		chip(root, 12, 64, "payroll.md"),
	];
	const sent = [
		chip(root, 222, 26, "leave.md"),
		chip(root, 222, 54, "travel.md"),
		chip(root, 222, 82, "2024.md"),
	];
	const [a, b] = cited;
	const [home] = sent;
	if (a && b && home) {
		draw(timeline, flow(root, a.x + a.width, 37, 222, 37), 500, 500);
		light(timeline, a, 900);
		light(timeline, home, 900);
		draw(timeline, flow(root, b.x + b.width, 75, 170, 75, MADE_UP), 1400, 400);
		light(timeline, b, 1800, MADE_UP, MADE_UP_TINT);
		const cross = hidden(text(root, 180, 79, "✕", { color: MADE_UP }));
		timeline.show(cross, 1800);
	}
	timeline.show(
		hidden(text(root, 12, 138, "cited but never sent", { color: COLOR.muted })),
		2200,
	);
	counter(timeline, root, 308, 138, 2300, 1, formatWhole);
};

export const contextSimilarityLoop: ExplainerScene = (root, timeline) => {
	const origin = [30, 118] as const;
	const ray = (degrees: number, length: number, color: string, at: number) => {
		const angle = (degrees * Math.PI) / 180;
		const x = origin[0] + Math.cos(angle) * length;
		const y = origin[1] - Math.sin(angle) * length;
		const path = line(root, origin[0], origin[1], x, y, color, 2);
		draw(timeline, path, at, 400);
		const tip = hidden(dot(root, x, y, 4, color).node);
		timeline.show(tip, at + 300, 150);
		return { x, y };
	};
	const question = ray(62, 112, MODEL, 200);
	timeline.show(
		hidden(
			text(root, question.x + 10, question.y + 4, "question", { color: MODEL }),
		),
		500,
	);
	ray(8, 130, COLOR.subtle, 700);
	ray(20, 100, COLOR.subtle, 850);
	ray(27, 124, FOUND, 1000);
	const arc = svg(
		"path",
		{
			d: "M73.9 95.6 A50 50 0 0 0 53.5 73.9",
			fill: "none",
			style: `stroke:${FOUND};stroke-width:2`,
			pathLength: 1,
			"stroke-dasharray": "1 1",
		},
		root,
	);
	draw(timeline, arc, 1500, 400);
	timeline.show(
		hidden(text(root, 156, 58, "nearest passage", { color: FOUND })),
		1300,
	);
	timeline.show(
		hidden(
			text(root, 190, 107, "cos of the angle", {
				size: 11,
				color: COLOR.muted,
			}),
		),
		1700,
	);
	counter(
		timeline,
		root,
		308,
		138,
		2000,
		Math.cos((35 * Math.PI) / 180),
		(value) => value.toFixed(3),
	);
};

export const overRefusalLoop: ExplainerScene = (root, timeline) => {
	const bubble = group(root, 12, 12);
	box(bubble, 0, 0, 270, 30, 8, { fill: REST });
	text(bubble, 12, 19, "This is not covered by the knowledge base.", {
		color: COLOR.strong,
	});
	timeline.show(bubble, 100);
	text(root, 12, 68, "Nearest passage", { size: 11, color: COLOR.subtle });
	bar(timeline, root, 12, 78, 200, 800, 0.71, { color: FOUND, height: 8 });
	const limit = line(root, 72, 70, 72, 94, COLOR.strong, 1.5);
	limit.style.strokeDashoffset = "0";
	text(root, 72, 107, "limit 0.30", {
		size: 11,
		anchor: "middle",
		color: COLOR.muted,
	});
	timeline.show(
		hidden(text(root, 222, 86, "0.71", { mono: true, color: FOUND })),
		1300,
	);
	timeline.show(
		hidden(
			text(root, 12, 138, "refused, but the passage was near", {
				color: COLOR.muted,
			}),
		),
		1800,
	);
	counter(timeline, root, 308, 138, 1900, 1, formatScore);
};

export const agreementLoop: ExplainerScene = (root, timeline) => {
	const lists = [["26", "5"], ["26", "5"], ["26"]];
	const marks = ["●", "▲", "■"];
	lists.forEach((figures, row) => {
		const y = 12 + row * 32;
		text(root, 12, y + 15, marks[row], {
			color: row ? COLOR.muted : COLOR.strong,
		});
		const words = chips(root, 34, y, figures);
		words.forEach((word, index) => {
			timeline.show(word.node, 100 + row * 120 + index * 80);
			light(
				timeline,
				word,
				row === 0 ? 800 : 800 + row * 600,
				MODEL,
				MODEL_TINT,
			);
		});
		if (row === 0) return;
		const share = row === 1 ? 1 : 0.5;
		bar(timeline, root, 124, y + 8, 96, 900 + row * 600, share, {
			color: MODEL,
		});
		const note = hidden(
			text(root, 232, y + 15, row === 1 ? "2 of 2" : "1 of 2", {
				mono: true,
				color: COLOR.muted,
			}),
		);
		timeline.show(note, 1100 + row * 600);
	});
	timeline.show(
		hidden(
			text(root, 12, 138, "shared figures, on average", { color: COLOR.muted }),
		),
		2500,
	);
	counter(timeline, root, 308, 138, 2600, 0.75, formatScore);
};
