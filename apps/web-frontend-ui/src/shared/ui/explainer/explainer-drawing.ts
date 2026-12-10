import { answerLines, wrapWords } from "@/shared/lib/explainer-text";
import {
	type Easing,
	type ExplainerStep,
	interpolate,
	type Tween,
	type TweenState,
	tweenStateAt,
} from "@/shared/lib/explainer-tweens";

const SVG_NAMESPACE: "http://www.w3.org/2000/svg" =
	"http://www.w3.org/2000/svg";

export const COLOR = {
	question: "var(--accent-brand)",
	passage: "var(--accent-diagram)",
	answer: "var(--accent-action)",
	dropped: "var(--status-error)",
	strong: "var(--text-strong)",
	body: "var(--text-body)",
	muted: "var(--text-muted)",
	subtle: "var(--text-subtle)",
	canvas: "var(--surface-canvas)",
	nested: "var(--surface-nested)",
	raised: "var(--surface-raised)",
	// Rows on the canvas have no stroke at rest (DESIGN.md, earned containers); a highlight fades one in.
	restingStroke: "transparent",
	strongBorder: "var(--border-strong)",
	questionTint: "var(--tint-brand)",
	answerTint: "var(--tint-action)",
	droppedTint: "var(--tint-error)",
	passageTint: "var(--tint-diagram)",
};

/* ---------- Timeline: applies pure tween states to SVG nodes ---------- */

type NumericProp =
	| "opacity"
	| "x"
	| "y"
	| "scale"
	| "rotate"
	| "draw"
	| "along"
	| "type"
	| "count"
	| "width"
	| "r";
type ColorProp = "fill" | "stroke";
type TweenProp = NumericProp | ColorProp | "text";

const TWEEN_PROPS: TweenProp[] = [
	"opacity",
	"x",
	"y",
	"scale",
	"rotate",
	"draw",
	"along",
	"type",
	"count",
	"width",
	"r",
	"fill",
	"stroke",
	"text",
];

export type TweenProps = Partial<Record<NumericProp, [number, number]>> &
	Partial<Record<ColorProp, [string, string]>> & {
		text?: [string | null, string];
	};

interface TweenExtra {
	path?: SVGPathElement;
	full?: string;
	format?: (value: number) => string;
}

interface TimelineTween extends Tween<number | string | null> {
	extra?: TweenExtra;
}

interface Placement {
	x: number;
	y: number;
	scale: number;
	rotate: number;
}

const placements = new WeakMap<Element, Placement>();
const pathLengths = new WeakMap<SVGPathElement, number>();

function placementOf(node: Element): Placement {
	const existing = placements.get(node);
	if (existing) return existing;
	const placement = { x: 0, y: 0, scale: 1, rotate: 0 };
	placements.set(node, placement);
	return placement;
}

function writeTransform(node: Element) {
	const { x, y, scale, rotate } = placementOf(node);
	let transform = `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
	if (rotate) transform += ` rotate(${rotate.toFixed(2)})`;
	if (scale !== 1) transform += ` scale(${scale.toFixed(4)})`;
	node.setAttribute("transform", transform);
}

function lengthOf(path: SVGPathElement): number {
	const known = pathLengths.get(path);
	if (known !== undefined) return known;
	const length = path.getTotalLength();
	pathLengths.set(path, length);
	return length;
}

export function positionOf(node: Element) {
	const { x, y } = placementOf(node);
	return { x, y };
}

function applyTween(
	node: SVGElement,
	prop: TweenProp,
	state: TweenState<TimelineTween>,
): boolean {
	const { tween, started, progress, eased } = state;
	const { from, to } = tween;
	if (prop === "fill" || prop === "stroke") {
		if (typeof to !== "string") return false;
		const start = typeof from === "string" ? from : to;
		const mixed = `color-mix(in oklab, ${to} ${(eased * 100).toFixed(1)}%, ${start})`;
		node.style.setProperty(
			prop,
			progress <= 0 ? start : progress >= 1 ? to : mixed,
		);
		return false;
	}
	if (prop === "text") {
		if (started && typeof to === "string") node.textContent = to;
		else if (!started && typeof from === "string") node.textContent = from;
		return false;
	}
	if (typeof from !== "number" || typeof to !== "number") return false;
	const value = interpolate(from, to, eased);
	switch (prop) {
		case "opacity":
			node.style.opacity = String(value);
			return false;
		case "x":
		case "y":
		case "scale":
		case "rotate":
			placementOf(node)[prop] = value;
			return true;
		case "draw":
			node.style.strokeDashoffset = String(1 - value);
			return false;
		case "along": {
			const path = tween.extra?.path;
			if (!path) return false;
			const point = path.getPointAtLength(value * lengthOf(path));
			const placement = placementOf(node);
			placement.x = point.x;
			placement.y = point.y;
			return true;
		}
		case "type": {
			const full = tween.extra?.full ?? "";
			node.textContent = full.slice(0, Math.round(value * full.length));
			return false;
		}
		case "count":
			node.textContent = tween.extra?.format?.(value) ?? String(value);
			return false;
		case "width":
		case "r":
			node.setAttribute(prop, String(value));
			return false;
	}
}

export class ExplainerTimeline {
	readonly steps: ExplainerStep[] = [];
	private readonly tracks = new Map<
		SVGElement,
		Map<TweenProp, TimelineTween[]>
	>();
	private end = 0;

	get total() {
		const lastStep = this.steps.at(-1)?.at ?? 0;
		return Math.max(this.end + 500, lastStep + 1800);
	}

	to(
		node: SVGElement,
		props: TweenProps,
		at: number,
		duration = 600,
		easing: Easing = "inOut",
		extra?: TweenExtra,
	) {
		let byProp = this.tracks.get(node);
		if (!byProp) {
			byProp = new Map();
			this.tracks.set(node, byProp);
		}
		for (const prop of TWEEN_PROPS) {
			const pair = props[prop];
			if (!pair) continue;
			const tweens = byProp.get(prop) ?? [];
			tweens.push({ at, duration, from: pair[0], to: pair[1], easing, extra });
			byProp.set(prop, tweens);
		}
		this.end = Math.max(this.end, at + duration);
	}

	show(node: SVGElement, at: number, duration = 450, rise = 0) {
		this.to(node, { opacity: [0, 1] }, at, duration, "out");
		if (rise) {
			const { y } = placementOf(node);
			this.to(node, { y: [y + rise, y] }, at, duration, "out");
		}
	}

	step(at: number, title: string, body: string) {
		this.steps.push({ at, title, body });
	}

	seal() {
		for (const byProp of this.tracks.values()) {
			for (const tweens of byProp.values()) tweens.sort((a, b) => a.at - b.at);
		}
		this.steps.sort((a, b) => a.at - b.at);
	}

	render(time: number) {
		for (const [node, byProp] of this.tracks) {
			let moved = false;
			for (const [prop, tweens] of byProp) {
				const state = tweenStateAt(tweens, time);
				if (state && applyTween(node, prop, state)) moved = true;
			}
			if (moved) writeTransform(node);
		}
	}
}

export interface ExplainerSceneEntry {
	scene: ExplainerScene;
	approach: string;
}

export type ExplainerScene = (
	root: SVGSVGElement,
	timeline: ExplainerTimeline,
) => void;

/* ---------- Drawing primitives ---------- */

type Attributes = Record<string, string | number>;

export function svg<Tag extends keyof SVGElementTagNameMap>(
	tag: Tag,
	attributes: Attributes = {},
	parent?: Element,
): SVGElementTagNameMap[Tag] {
	const node = document.createElementNS(SVG_NAMESPACE, tag);
	for (const [name, value] of Object.entries(attributes)) {
		node.setAttribute(name, String(value));
	}
	parent?.appendChild(node);
	return node;
}

export function group(parent: Element, x = 0, y = 0): SVGGElement {
	const node = svg("g", {}, parent);
	const placement = placementOf(node);
	placement.x = x;
	placement.y = y;
	writeTransform(node);
	return node;
}

export function label(
	parent: Element,
	x: number,
	y: number,
	content: string,
	className: string,
	attributes: Attributes = {},
): SVGTextElement {
	const node = svg("text", { x, y, class: className, ...attributes }, parent);
	node.textContent = content;
	return node;
}

export function box(
	parent: Element,
	x: number,
	y: number,
	width: number,
	height: number,
	radius: number,
	attributes: Attributes = {},
): SVGRectElement {
	return svg(
		"rect",
		{ x, y, width, height, rx: radius, ...attributes },
		parent,
	);
}

// A path that can be drawn on with the "draw" tween.
export function strokePath(
	parent: Element,
	d: string,
	className: string,
	attributes: Attributes = {},
): SVGPathElement {
	return svg(
		"path",
		{
			d,
			class: className,
			pathLength: 1,
			"stroke-dasharray": "1 1",
			...attributes,
		},
		parent,
	);
}

export const curve = (x1: number, y1: number, x2: number, y2: number) => {
	const middle = (x1 + x2) / 2;
	return `M${x1} ${y1} C${middle} ${y1} ${middle} ${y2} ${x2} ${y2}`;
};

const PILL_CHARACTER_WIDTH = 6.2;

export function pill(
	parent: Element,
	x: number,
	y: number,
	content: string,
	color: string,
	anchor: "start" | "middle" | "end" = "start",
): SVGGElement {
	const node = group(parent, x, y);
	const width = content.length * PILL_CHARACTER_WIDTH + 16;
	const left = anchor === "end" ? -width : anchor === "middle" ? -width / 2 : 0;
	box(node, left, -9, width, 18, 9, {
		fill: COLOR.canvas,
		stroke: color,
		"stroke-width": 1,
	});
	label(node, left + 8, 3.5, content, "diagram-kind", {
		style: `fill:${color}`,
	});
	return node;
}

export function hidden<Node extends SVGElement>(node: Node): Node {
	node.style.opacity = "0";
	return node;
}

export function packet(
	timeline: ExplainerTimeline,
	parent: Element,
	path: SVGPathElement,
	at: number,
	color: string,
	duration = 900,
	radius = 3.4,
) {
	const dot = hidden(group(parent));
	svg("circle", { r: radius, fill: color }, dot);
	timeline.to(dot, { along: [0, 1] }, at, duration, "inOut", { path });
	timeline.to(dot, { opacity: [0, 1] }, at, 100, "linear");
	timeline.to(dot, { opacity: [1, 0] }, at + duration - 140, 140, "linear");
	return dot;
}

export interface TypedAnswer {
	end: number;
	lines: { y: number; citedPaths: string[] }[];
}

export function typeAnswer(
	timeline: ExplainerTimeline,
	parent: Element,
	x: number,
	y: number,
	answer: string,
	maxCharacters: number,
	lineHeight: number,
	at: number,
	charactersPerSecond = 80,
): TypedAnswer {
	let time = at;
	const lines = answerLines(answer, maxCharacters).map((line, index) => {
		const lineY = y + index * lineHeight;
		const text = svg("text", { x, y: lineY, class: "diagram-answer" }, parent);
		for (const segment of line.segments) {
			const span = svg(
				"tspan",
				segment.isCitation ? { class: "diagram-cite" } : {},
				text,
			);
			const duration = (segment.text.length / charactersPerSecond) * 1000;
			timeline.to(span, { type: [0, 1] }, time, duration, "linear", {
				full: segment.text,
			});
			time += duration;
		}
		return { y: lineY, citedPaths: line.citedPaths };
	});
	return { end: time, lines };
}

/* ---------- Shared diagram pieces ---------- */

export type StageKind = "retrieval" | "fusion" | "scoring" | "model" | "answer";

const STAGE_KINDS: Record<StageKind, { label: string; color: string }> = {
	retrieval: { label: "RETRIEVAL", color: COLOR.passage },
	fusion: { label: "FUSION", color: COLOR.body },
	scoring: { label: "SCORING", color: COLOR.question },
	model: { label: "MODEL CALL", color: COLOR.question },
	answer: { label: "ANSWER", color: COLOR.answer },
};

export interface StageSpec {
	x: number;
	y: number;
	width: number;
	height: number;
	kind: StageKind;
	title: string;
	detail: string;
	note?: string;
	callsModel?: boolean;
}

export interface Stage {
	node: SVGGElement;
	halo: SVGGElement;
	frame: SVGRectElement;
	note: SVGGElement;
	color: string;
	activated: boolean;
}

export function stageNode(parent: Element, spec: StageSpec): Stage {
	const kind = STAGE_KINDS[spec.kind];
	const node = group(parent, spec.x, spec.y);
	node.style.opacity = "0.4";
	const halo = hidden(group(node));
	box(
		halo,
		-spec.width / 2 - 6,
		-spec.height / 2 - 6,
		spec.width + 12,
		spec.height + 12,
		15,
		{ class: "diagram-halo", style: `stroke:${kind.color}` },
	);
	const frame = box(
		node,
		-spec.width / 2,
		-spec.height / 2,
		spec.width,
		spec.height,
		10,
		{ class: "diagram-node" },
	);
	label(
		node,
		-spec.width / 2,
		-spec.height / 2 - 9,
		kind.label,
		"diagram-kind",
		{
			style: `fill:${kind.color}`,
		},
	);
	if (spec.callsModel) {
		const badge = group(node, spec.width / 2 - 30, -spec.height / 2 - 13);
		box(badge, 0, -6, 30, 14, 7, { fill: COLOR.questionTint });
		label(badge, 15, 4, "LLM", "diagram-kind", {
			style: `fill:${COLOR.question}`,
			"text-anchor": "middle",
		});
	}
	label(node, 0, -3, spec.title, "diagram-label", { "text-anchor": "middle" });
	label(node, 0, 14, spec.detail, "diagram-sub", { "text-anchor": "middle" });
	const note = hidden(group(node, 0, spec.height / 2 + 20));
	if (spec.note) {
		label(note, 0, 0, spec.note, "diagram-note", { "text-anchor": "middle" });
	}
	return { node, halo, frame, note, color: kind.color, activated: false };
}

export function activate(
	timeline: ExplainerTimeline,
	stage: Stage,
	at: number,
	tint?: string,
) {
	if (!stage.activated) {
		stage.activated = true;
		timeline.to(stage.node, { opacity: [0.4, 1] }, at - 300, 400, "out");
	}
	timeline.to(
		stage.frame,
		{ stroke: [COLOR.strongBorder, stage.color] },
		at,
		400,
		"out",
	);
	if (tint)
		timeline.to(stage.frame, { fill: [COLOR.nested, tint] }, at, 500, "out");
	timeline.to(stage.halo, { opacity: [0, 0.9] }, at, 150, "linear");
	timeline.to(stage.halo, { opacity: [0.9, 0] }, at + 150, 800, "out");
	timeline.to(stage.halo, { scale: [1, 1.16] }, at, 950, "out");
	timeline.show(stage.note, at + 300, 450, 6);
}

export function questionCard(
	parent: Element,
	x: number,
	y: number,
	question: string,
) {
	const node = group(parent, x, y);
	box(node, -75, -54, 150, 108, 12, {
		fill: COLOR.questionTint,
		stroke: COLOR.question,
		"stroke-width": 1,
	});
	label(node, -63, -34, "QUESTION", "diagram-kind", {
		style: `fill:${COLOR.question}`,
	});
	wrapWords(question, 22)
		.slice(0, 5)
		.forEach((line, index) => {
			label(node, -63, -14 + index * 14, line, "diagram-question");
		});
	return node;
}

export function answerPanel(
	timeline: ExplainerTimeline,
	parent: Element,
	at: number,
	answer: string,
): TypedAnswer {
	const panel = group(parent);
	box(panel, 20, 356, 920, 92, 12, { class: "diagram-panel" });
	label(panel, 40, 380, "ANSWER", "diagram-kind", {
		style: `fill:${COLOR.answer}`,
	});
	return typeAnswer(timeline, panel, 40, 403, answer, 128, 19, at);
}

export function cutLine(
	timeline: ExplainerTimeline,
	parent: Element,
	x1: number,
	x2: number,
	y: number,
	text: string,
	at: number,
) {
	const rule = strokePath(parent, `M${x1} ${y} L${x2} ${y}`, "diagram-cut");
	const tag = hidden(group(parent, x2, y));
	box(tag, -96, -10, 96, 20, 10, {
		fill: COLOR.canvas,
		stroke: COLOR.answer,
	});
	label(tag, -48, 4, text, "diagram-kind", {
		style: `fill:${COLOR.answer}`,
		"text-anchor": "middle",
	});
	timeline.to(rule, { draw: [0, 1] }, at, 700);
	timeline.show(tag, at + 400, 400);
}
