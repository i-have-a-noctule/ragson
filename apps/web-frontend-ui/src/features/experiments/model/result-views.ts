import {
	Clock,
	FileText,
	Info,
	LayoutGrid,
	type LucideIcon,
	Settings2,
	Target,
	Trophy,
} from "lucide-react";

export const RESULT_VIEW_IDS = [
	"overview",
	"scoreboard",
	"latency",
	"categories",
	"questions",
	"setup",
	"details",
] as const;

export type ResultView = (typeof RESULT_VIEW_IDS)[number];

/** Every visit opens here, a new experiment too: the verdict, then live progress while it runs. */
export const DEFAULT_RESULT_VIEW: ResultView = "overview";

/** The views whose numbers the tie-break changes, where its switch shows. */
export const TIE_BREAK_VIEWS: ReadonlySet<ResultView> = new Set([
	"overview",
	"categories",
]);

export const RESULT_VIEWS: readonly {
	id: ResultView;
	label: string;
	icon: LucideIcon;
}[] = [
	{ id: "overview", label: "Overview", icon: Trophy },
	{ id: "scoreboard", label: "Scoreboard", icon: Target },
	{ id: "latency", label: "Latency", icon: Clock },
	{ id: "categories", label: "Categories", icon: LayoutGrid },
	{ id: "questions", label: "Questions", icon: FileText },
	{ id: "setup", label: "Setup", icon: Settings2 },
	{ id: "details", label: "Details", icon: Info },
];

export const isResultView = (value: string): value is ResultView =>
	RESULT_VIEW_IDS.some((viewId) => viewId === value);
