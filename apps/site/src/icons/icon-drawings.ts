/*
 * The Ragson icons of the site. They follow the root ICONS.md: a 1.5px line on a 24px grid, a brim
 * under what stands, a crown on what is grabbed, and one signal part that turns violet at 20px and
 * larger. The drawings marked "console" are copies of apps/console/src/shared/ui/icons, so
 * the site and the console show the same picture for the same meaning.
 */

export type IconPartRole = "shape" | "line" | "detail";

export interface IconPart {
	d: string;
	role: IconPartRole;
	signal: boolean;
}

export interface IconDrawing {
	parts: readonly IconPart[];
	signalTone?: "error";
}

const BRIM = "M3 19.5c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3";
const brimAt = (y: number) => `M3 ${y}c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3`;
const circle = (cx: number, cy: number, r: number) => `M${cx} ${cy - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}Z`;
const square = (x: number, y: number) =>
	`M${x + 1.5} ${y}h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 ${x} ${y + 5.5}v-4A1.5 1.5 0 0 1 ${x + 1.5} ${y}Z`;

const shape = (d: string, signal = false): IconPart => ({ d, role: "shape", signal });
const line = (d: string, signal = false): IconPart => ({ d, role: "line", signal });
const detail = (d: string, signal = false): IconPart => ({ d, role: "detail", signal });

export const ICON_DRAWINGS = {
	// console: FlaskIcon
	flask: {
		parts: [
			shape("M10 3h4v5.2l4.4 7.7a1.6 1.6 0 0 1-1.4 2.4H7a1.6 1.6 0 0 1-1.4-2.4L10 8.2Z"),
			line("M8.5 3h7"),
			detail("M7.9 13h8.2", true),
			line(BRIM),
		],
	},
	// console: DatabaseIcon
	database: {
		parts: [
			shape("M5 6.5a7 2.5 0 0 1 14 0v11a7 2.5 0 0 1-14 0Z"),
			detail("M5 6.5a7 2.5 0 0 0 14 0"),
			detail("M5 12a7 2.5 0 0 0 14 0", true),
		],
	},
	// console: AgentIcon
	agent: {
		parts: [
			shape("M9 7.5a3 3 0 0 1 6 0Z", true),
			line("M5.5 7.5c0.43 0.97 1.45 1.48 2.9 1.7h7.2c1.45 -0.22 2.46 -0.73 2.9 -1.7", true),
			shape("M6.5 11.5h11a2 2 0 0 1 2 2V18a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 18v-4.5a2 2 0 0 1 2-2Z"),
			detail("M9.5 15.25v1"),
			detail("M14.5 15.25v1"),
		],
	},
	// console: CheckIcon
	check: { parts: [line("M4.5 12.5l4.5 4.5c3.2-4.6 6.4-8 10.5-10.5", true)] },
	// console: ClockIcon
	clock: { parts: [shape(circle(12, 12, 9)), detail("M12 7.5V12l3 2", true)] },
	// console: GaugeIcon
	gauge: { parts: [shape("M4 14.5a8 8 0 0 1 16 0Z"), detail("M12 14.5l3.2-4.2", true), line(brimAt(17))] },
	// console: CoinsIcon
	coins: {
		parts: [line("M8 15.3A6 6 0 1 1 15.3 8"), shape(circle(14.5, 14.5, 6), true), detail("M14.5 12v5")],
	},
	// console: HashIcon
	hash: { parts: [line("M9.5 4L8 20"), line("M16 4l-1.5 16"), line("M4.5 9h15.5", true), line("M4 15h15.5")] },
	// console: DocumentIcon
	document: {
		parts: [
			shape("M6.5 3h7.5l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3Z"),
			detail("M14 3v3.5a1.5 1.5 0 0 0 1.5 1.5H19"),
			detail("M8.5 12.5h7", true),
			detail("M8.5 16h4.5"),
		],
	},
	// console: PlayIcon
	play: { parts: [shape("M7.5 5.2v13.6a1 1 0 0 0 1.5.86l10.6-6.8a1 1 0 0 0 0-1.72L9 4.34a1 1 0 0 0-1.5.86Z", true)] },
	// console: PlusIcon
	plus: { parts: [line("M12 5v14"), line("M5 12h14", true)] },
	// console: ArrowRightIcon
	"arrow-right": { parts: [line("M4.5 12h15"), line("M13.5 6l6 6-6 6", true)] },
	// console: RefreshIcon
	refresh: {
		parts: [
			line("M3.5 12a8.5 8.5 0 0 1 14.7-5.8l2.3 2.3"),
			line("M20.5 3.5v5h-5", true),
			line("M20.5 12a8.5 8.5 0 0 1-14.7 5.8l-2.3-2.3"),
			line("M8.5 15.5h-5v5", true),
		],
	},
	// console: SparklesIcon
	sparkles: {
		parts: [
			shape("M10 3.5c.6 3.6 2.4 5.4 6 6-3.6.6-5.4 2.4-6 6-.6-3.6-2.4-5.4-6-6 3.6-.6 5.4-2.4 6-6Z"),
			shape("M17.5 14c.3 1.6 1 2.2 2.5 2.5-1.5.3-2.2.9-2.5 2.5-.3-1.6-1-2.2-2.5-2.5 1.5-.3 2.2-.9 2.5-2.5Z", true),
		],
	},

	// New for the site. Each names its signal part.

	// A lens; the signal is its glint.
	search: { parts: [shape(circle(10.5, 10.5, 6.5)), line("M15.2 15.2l5.3 5.3"), detail("M7.5 10a3 3 0 0 1 3-3", true)] },
	// Ranked bars, shortest last; the signal is the bar that rose to the top.
	rank: {
		parts: [
			line("M9 6h11", true),
			line("M9 12h8"),
			line("M9 18h5"),
			detail("M4.5 6h.01"),
			detail("M4.5 12h.01"),
			detail("M4.5 18h.01"),
		],
	},
	// A speech bubble; the signal is the first line of the answer.
	answer: {
		parts: [
			shape("M5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 4v-4h-1A1.5 1.5 0 0 1 4 14.5v-9A1.5 1.5 0 0 1 5.5 4Z"),
			detail("M8 8.5h8", true),
			detail("M8 12h5"),
		],
	},
	// A judge's scale: a crown on the post, a brim at the base; the signal is contender A's pan.
	scale: {
		parts: [
			line("M12 5v13.5"),
			line("M5 8h14"),
			shape("M10.5 5a1.5 1.5 0 0 1 3 0Z"),
			line("M5 8l-2.5 5.5M5 8l2.5 5.5M19 8l-2.5 5.5M19 8l2.5 5.5"),
			shape("M2.5 13.5a2.5 2.5 0 0 0 5 0Z", true),
			shape("M16.5 13.5a2.5 2.5 0 0 0 5 0Z"),
			line("M7 18.5c0.33 0.74 1.1 1.13 2.2 1.3h5.6c1.1 -0.17 1.87 -0.56 2.2 -1.3"),
		],
	},
	// An eye; the signal is the pupil.
	eye: {
		parts: [
			shape("M2.5 12c2.2-4.1 5.4-6.2 9.5-6.2s7.3 2.1 9.5 6.2c-2.2 4.1-5.4 6.2-9.5 6.2S4.7 16.1 2.5 12Z"),
			shape(circle(12, 12, 2.5), true),
		],
	},
	// A cup on a brim; the signal is the cup.
	trophy: {
		parts: [
			shape("M7.5 4h9v4.5a4.5 4.5 0 0 1-9 0Z", true),
			line("M7.5 5.5h-2a2 2 0 0 0 2 3.5"),
			line("M16.5 5.5h2a2 2 0 0 1-2 3.5"),
			line("M12 13v4"),
			line("M5 17c0.47 1.03 1.57 1.57 3.1 1.8h7.8c1.53 -0.23 2.63 -0.77 3.1 -1.8"),
		],
	},
	// Four chunks; the signal is the chunk that was retrieved.
	chunks: { parts: [shape(square(4, 4)), shape(square(13, 4)), shape(square(4, 13)), shape(square(13, 13), true)] },
	// A prompt; the signal is the cursor.
	terminal: { parts: [line("M5 7l5 5-5 5"), line("M12.5 17.5h6.5", true)] },
	// Two sheets; the signal is the copied line.
	copy: {
		parts: [
			line("M8.5 7.5v-2A1.5 1.5 0 0 1 10 4h8.5A1.5 1.5 0 0 1 20 5.5V14a1.5 1.5 0 0 1-1.5 1.5h-2"),
			shape("M5.5 8.5h9A1.5 1.5 0 0 1 16 10v8.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 18.5V10a1.5 1.5 0 0 1 1.5-1.5Z"),
			detail("M7 13h6", true),
		],
	},
	// A box and the arrow that leaves it; the signal is the arrow.
	"external-link": {
		parts: [
			line("M18.5 13.5v5A1.5 1.5 0 0 1 17 20H5.5A1.5 1.5 0 0 1 4 18.5V7a1.5 1.5 0 0 1 1.5-1.5h5"),
			line("M11 13l9-9", true),
			line("M14.5 4H20v5.5", true),
		],
	},
	"arrow-left": { parts: [line("M19.5 12h-15"), line("M10.5 6l-6 6 6 6", true)] },
	x: { parts: [line("M6 6l12 12", true), line("M18 6L6 18")] },
	// Two lines; the signal is the lower one.
	menu: { parts: [line("M4 9h16"), line("M4 15h16", true)] },
	minus: { parts: [line("M5 12h14", true)] },
	// Two bars; the signal is both, one mark of one meaning.
	pause: { parts: [line("M9 6.5v11M15 6.5v11", true)] },
	// An arrow that lands on a brim; the signal is the head.
	download: { parts: [line("M12 3.5v10"), line("M7.5 9.5l4.5 4.5 4.5-4.5", true), line(brimAt(17))] },
	// A path between two stops; the signal is the folder it reaches.
	route: {
		parts: [shape(circle(6, 17.5, 2)), shape(circle(18, 5.5, 2), true), line("M8 17.5h8.5a3 3 0 0 0 0-6h-9a3 3 0 0 1 0-6H16")],
	},
	// One question split in two; the signal is the new branch.
	split: { parts: [line("M7 4v16"), line("M7 16c0-4.5 10-3.5 10-8.5"), shape(circle(17, 5.5, 2), true)] },
	// Two lists merged into one ranking; the signal is the head.
	merge: {
		parts: [line("M4 6.5h4.5c3 0 4 5.5 7 5.5H20"), line("M4 17.5h4.5c3 0 4-5.5 7-5.5"), line("M17 9l3 3-3 3", true)],
	},
	// A pulse line, all signal.
	activity: { parts: [line("M3 12h4l2.5-6.5 5 13 2.5-6.5h4", true)] },
	// A cloud, all signal.
	cloud: { parts: [shape("M7.5 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.7 10.6a4 4 0 0 0 .8 7.9Z", true)] },
	// Three linked concepts; the signal is the node the search started from.
	graph: {
		parts: [
			shape(circle(12, 5, 2), true),
			shape(circle(5.5, 18, 2)),
			shape(circle(18.5, 18, 2)),
			line("M11.1 6.8l-4.7 9.4"),
			line("M12.9 6.8l4.7 9.4"),
			line("M7.5 18h9"),
		],
	},
	// A shield; the signal is the check.
	shield: {
		parts: [
			shape("M12 3.5l7 2.6v5.4c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6.1Z"),
			line("M8.8 12.3l2.2 2.2 4.3-4.5", true),
		],
	},
	server: {
		parts: [
			shape("M4.5 3.5h15a1.5 1.5 0 0 1 1.5 1.5v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 7.5V5a1.5 1.5 0 0 1 1.5-1.5Z"),
			shape("M4.5 11h15a1.5 1.5 0 0 1 1.5 1.5V15a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15v-2.5A1.5 1.5 0 0 1 4.5 11Z"),
			detail("M7 6.25h.01", true),
			detail("M7 13.75h.01", true),
			line(BRIM),
		],
	},
	sliders: {
		parts: [line("M3 7h18"), line("M3 13h18"), line("M3 19h18"), shape("M12.5 7a2.5 2.5 0 0 1 5 0Z"), shape("M5.5 13a2.5 2.5 0 0 1 5 0Z", true), shape("M10.5 19a2.5 2.5 0 0 1 5 0Z")],
	},
	// The results of the run show the console, which still takes these from lucide (ICONS.md, section 6).
	grid: { parts: [line("M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2Z"), line("M3 9h18"), line("M3 15h18"), line("M9 3v18"), line("M15 3v18")] },
	"layout-grid": { parts: [line("M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1Z"), line("M15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1Z"), line("M15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1Z"), line("M4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1Z")] },
	settings: { parts: [line("M14 17H5"), line("M19 7h-9"), line("M17 14a3 3 0 1 1 0 6a3 3 0 1 1 0 -6Z"), line("M7 4a3 3 0 1 1 0 6a3 3 0 1 1 0 -6Z")] },
	info: { parts: [line("M12 2a10 10 0 1 1 0 20a10 10 0 1 1 0 -20Z"), line("M12 16v-4"), line("M12 8h.01")] },
	"list-tree": { parts: [line("M8 5h13"), line("M13 12h8"), line("M13 19h8"), line("M3 10a2 2 0 0 0 2 2h3"), line("M3 5v12a2 2 0 0 0 2 2h3")] },
	columns: { parts: [line("M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2Z"), line("M12 3v18")] },
	"arrow-left-right": { parts: [line("M8 3 4 7l4 4"), line("M4 7h16"), line("m16 21 4-4-4-4"), line("M20 17H4")] },
	"list-checks": { parts: [line("M13 5h8"), line("M13 12h8"), line("M13 19h8"), line("m3 17 2 2 4-4"), line("m3 7 2 2 4-4")] },
	users: { parts: [line("M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"), line("M16 3.128a4 4 0 0 1 0 7.744"), line("M22 21v-2a4 4 0 0 0-3-3.87"), line("M9 3a4 4 0 1 1 0 8a4 4 0 1 1 0 -8Z")] },
	"list-ordered": { parts: [line("M11 5h10"), line("M11 12h10"), line("M11 19h10"), line("M4 4h1v5"), line("M4 9h2"), line("M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02")] },
	"chart-scatter": { parts: [line("M7.5 7a0.5 0.5 0 1 1 0 1a0.5 0.5 0 1 1 0 -1Z"), line("M18.5 5a0.5 0.5 0 1 1 0 1a0.5 0.5 0 1 1 0 -1Z"), line("M11.5 11a0.5 0.5 0 1 1 0 1a0.5 0.5 0 1 1 0 -1Z"), line("M7.5 16a0.5 0.5 0 1 1 0 1a0.5 0.5 0 1 1 0 -1Z"), line("M17.5 14a0.5 0.5 0 1 1 0 1a0.5 0.5 0 1 1 0 -1Z"), line("M3 3v16a2 2 0 0 0 2 2h16")] },
	"trending-up": { parts: [line("M16 7h6v6"), line("m22 7-8.5 8.5-5-5L2 17")] },
	timer: { parts: [line("M10 2L14 2"), line("M12 14L15 11"), line("M12 6a8 8 0 1 1 0 16a8 8 0 1 1 0 -16Z")] },
	zap: { parts: [line("M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z")] },
	cpu: { parts: [line("M12 20v2"), line("M12 2v2"), line("M17 20v2"), line("M17 2v2"), line("M2 12h2"), line("M2 17h2"), line("M2 7h2"), line("M20 12h2"), line("M20 17h2"), line("M20 7h2"), line("M7 20v2"), line("M7 2v2"), line("M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2Z"), line("M9 8h6a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1Z")] },
	filter: { parts: [line("M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z")] },
	"log-in": { parts: [line("m10 17 5-5-5-5"), line("M15 12H3"), line("M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4")] },
	"log-out": { parts: [line("m16 17 5-5-5-5"), line("M21 12H9"), line("M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4")] },
	flag: { parts: [line("M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528")] },
	"message-square": { parts: [line("M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z")] },
	"shield-check": { parts: [line("M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"), line("m9 12 2 2 4-4")] },
	"chevron-up": { parts: [line("m18 15-6-6-6 6")] },
	"chevron-down": { parts: [line("m6 9 6 6 6-6")] },
} satisfies Record<string, IconDrawing>;

export type IconName = keyof typeof ICON_DRAWINGS;
