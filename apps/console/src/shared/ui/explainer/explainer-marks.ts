import { formatInt } from "@/shared/lib/format";
import {
	box,
	COLOR,
	type ExplainerTimeline,
	group,
	hidden,
	label,
	strokePath,
	svg,
} from "./explainer-drawing";

/* The small drawing vocabulary that the loops and the step by step scenes share. */

export const FOUND = COLOR.passage;
export const MADE_UP = COLOR.dropped;
export const MODEL = COLOR.question;
export const ANSWER = COLOR.answer;
export const FOUND_TINT =
	"color-mix(in srgb, var(--accent-diagram) 18%, var(--surface-nested))";
export const MADE_UP_TINT =
	"color-mix(in srgb, var(--status-error) 18%, var(--surface-nested))";
export const MODEL_TINT =
	"color-mix(in srgb, var(--accent-brand) 20%, var(--surface-nested))";
export const REST = COLOR.raised;
/** Something done twice: it is waste, not a failure, so it takes no coral. */
export const REPEATED = COLOR.strong;
export const REPEATED_TINT = COLOR.strongBorder;

type Anchor = "start" | "middle" | "end";
interface TextOptions {
	size?: number;
	color?: string;
	anchor?: Anchor;
	mono?: boolean;
	weight?: number;
}

export function text(
	parent: Element,
	x: number,
	y: number,
	content: string,
	{
		size = 12,
		color = COLOR.body,
		anchor = "start",
		mono = false,
		weight = 400,
	}: TextOptions = {},
) {
	return label(parent, x, y, content, mono ? "loop-mono" : "loop-text", {
		"text-anchor": anchor,
		style: `fill:${color};font-size:${size}px;font-weight:${weight}`,
	});
}

export interface Chip {
	node: SVGGElement;
	frame: SVGRectElement;
	text: SVGTextElement;
	x: number;
	y: number;
	width: number;
	height: number;
	word: string;
}

const MONO_WIDTH = 0.6;
export const chipWidth = (word: string, size = 12, padding = 7) =>
	word.length * size * MONO_WIDTH + padding * 2;

export function chip(
	parent: Element,
	x: number,
	y: number,
	word: string,
	size = 12,
	height = 22,
): Chip {
	const node = group(parent, x, y);
	const width = chipWidth(word, size);
	const frame = box(node, 0, 0, width, height, 5, { fill: REST });
	const caption = text(node, width / 2, height / 2 + size * 0.36, word, {
		size,
		anchor: "middle",
		mono: true,
	});
	return { node, frame, text: caption, x, y, width, height, word };
}

/** Words in a row that wraps at `maxWidth`. */
export function chips(
	parent: Element,
	x: number,
	y: number,
	words: readonly string[],
	{
		size = 12,
		height = 22,
		gap = 5,
		maxWidth = Number.POSITIVE_INFINITY,
		rowGap = 6,
	} = {},
) {
	let left = x;
	let top = y;
	return words.map((word) => {
		const width = chipWidth(word, size);
		if (left + width > x + maxWidth && left > x) {
			left = x;
			top += height + rowGap;
		}
		const next = chip(parent, left, top, word, size, height);
		left += width + gap;
		return next;
	});
}

export function light(
	timeline: ExplainerTimeline,
	target: Chip,
	at: number,
	color = FOUND,
	tint = FOUND_TINT,
	duration = 260,
) {
	timeline.to(target.frame, { fill: [REST, tint] }, at, duration, "out");
	timeline.to(target.text, { fill: [COLOR.body, color] }, at, duration, "out");
}
export const dim = (
	timeline: ExplainerTimeline,
	node: SVGElement,
	at: number,
	to = 0.28,
	duration = 300,
) => timeline.to(node, { opacity: [1, to] }, at, duration, "out");

interface CounterOptions {
	size?: number;
	anchor?: Anchor;
	color?: string;
	duration?: number;
	from?: number;
}

/** A number that counts up to its value. */
export function counter(
	timeline: ExplainerTimeline,
	parent: Element,
	x: number,
	y: number,
	at: number,
	value: number,
	format: (value: number) => string,
	{
		size = 26,
		anchor = "end",
		color = COLOR.strong,
		duration = 600,
		from = 0,
	}: CounterOptions = {},
) {
	const node = hidden(
		text(parent, x, y, format(from), {
			size,
			anchor,
			color,
			weight: 500,
			mono: true,
		}),
	);
	timeline.to(node, { opacity: [0, 1] }, at, 220, "out");
	timeline.to(node, { count: [from, value] }, at, duration, "out", { format });
	return node;
}

interface BarOptions {
	height?: number;
	color?: string;
	duration?: number;
	track?: boolean;
}

export function bar(
	timeline: ExplainerTimeline,
	parent: Element,
	x: number,
	y: number,
	width: number,
	at: number,
	fraction: number,
	{
		height = 6,
		color = COLOR.body,
		duration = 600,
		track = true,
	}: BarOptions = {},
) {
	if (track) box(parent, x, y, width, height, height / 2, { fill: REST });
	const fill = box(parent, x, y, 0, height, height / 2, { fill: color });
	timeline.to(fill, { width: [0, width * fraction] }, at, duration, "out");
	return fill;
}

export function line(
	parent: Element,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	color: string = COLOR.strongBorder,
	width = 1.25,
) {
	return strokePath(parent, `M${x1} ${y1} L${x2} ${y2}`, "loop-line", {
		style: `stroke:${color};stroke-width:${width}`,
	});
}

export function flow(
	parent: Element,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	color: string = FOUND,
	width = 1.25,
) {
	const middle = (x1 + x2) / 2;
	return strokePath(
		parent,
		`M${x1} ${y1} C${middle} ${y1} ${middle} ${y2} ${x2} ${y2}`,
		"loop-line",
		{
			style: `stroke:${color};stroke-width:${width}`,
		},
	);
}
export function drop(
	parent: Element,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	color: string = FOUND,
) {
	const middle = (y1 + y2) / 2;
	return strokePath(
		parent,
		`M${x1} ${y1} C${x1} ${middle} ${x2} ${middle} ${x2} ${y2}`,
		"loop-line",
		{
			style: `stroke:${color};stroke-width:1.25`,
		},
	);
}
export const draw = (
	timeline: ExplainerTimeline,
	path: SVGPathElement,
	at: number,
	duration = 420,
) => {
	timeline.to(path, { opacity: [0, 1] }, at, 60, "linear");
	timeline.to(path, { draw: [0, 1] }, at, duration, "inOut");
};

export function dot(
	parent: Element,
	x: number,
	y: number,
	radius = 4,
	color: string = COLOR.body,
) {
	const node = group(parent, x, y);
	const circle = svg("circle", { r: radius, style: `fill:${color}` }, node);
	return { node, circle, x, y };
}

/** A page: a small sheet with text lines, for a document or a passage. */
export function page(
	parent: Element,
	x: number,
	y: number,
	width: number,
	height: number,
	color: string = COLOR.subtle,
	lines = 3,
) {
	const node = group(parent, x, y);
	const frame = box(node, 0, 0, width, height, 4, {
		fill: COLOR.nested,
		stroke: color,
		"stroke-width": 1,
	});
	for (let index = 0; index < lines; index++)
		box(
			node,
			6,
			7 + index * ((height - 10) / lines),
			(width - 12) * (index === lines - 1 ? 0.6 : 1),
			2.5,
			1.25,
			{ fill: color },
		);
	return { node, frame };
}

export function node(
	parent: Element,
	x: number,
	y: number,
	width: number,
	height: number,
	title: string,
	color: string = MODEL,
	size = 12,
) {
	const wrapper = group(parent, x, y);
	const frame = box(wrapper, 0, 0, width, height, 8, {
		fill: COLOR.nested,
		stroke: color,
		"stroke-width": 1,
	});
	text(wrapper, width / 2, height / 2 + size * 0.35, title, {
		size,
		anchor: "middle",
		color: COLOR.strong,
		weight: 500,
	});
	return { node: wrapper, frame };
}
export const pulse = (
	timeline: ExplainerTimeline,
	frame: SVGElement,
	at: number,
	tint = MODEL_TINT,
) => {
	timeline.to(frame, { fill: [COLOR.nested, tint] }, at, 200, "out");
	timeline.to(frame, { fill: [tint, COLOR.nested] }, at + 260, 420, "out");
};

/** The one line under a loop that says what it showed. */
export const caption = (
	root: SVGSVGElement,
	timeline: ExplainerTimeline,
	content: string,
	at: number,
) =>
	timeline.show(
		hidden(text(root, 12, 138, content, { color: COLOR.muted })),
		at,
	);

/** A ranked list of passages; each share is the length of its bar. */
export function ranks(
	root: SVGSVGElement,
	timeline: ExplainerTimeline,
	widths: readonly number[],
	pitch = 18,
	x = 12,
	width = 170,
) {
	return widths.map((share, index) => {
		const row = group(root, x, 8 + index * pitch);
		const frame = box(row, 0, 0, width, pitch - 4, 4, { fill: REST });
		const fill = box(
			row,
			6,
			(pitch - 4) / 2 - 1.5,
			(width - 12) * share,
			3,
			1.5,
			{ fill: COLOR.subtle },
		);
		timeline.show(row, 40 + index * 60, 220, 4);
		return { row, frame, fill };
	});
}

/** A count that ticks up as whole numbers. */
export const formatWhole = (value: number) => formatInt(Math.round(value));

/** The left edge of a 960 x 460 stage, and the title of one of its groups. */
export const STAGE_LEFT = 24;
export const stageTitle = (
	parent: Element,
	x: number,
	y: number,
	content: string,
	color: string = COLOR.subtle,
) => text(parent, x, y, content, { color, weight: 500 });
