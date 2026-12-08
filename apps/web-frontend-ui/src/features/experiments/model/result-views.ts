import {
	Clock,
	FileText,
	LayoutGrid,
	type LucideIcon,
	Target,
	Trophy,
} from "lucide-react";

export const RESULT_VIEW_IDS = [
	"overview",
	"scoreboard",
	"latency",
	"categories",
	"questions",
] as const;

export type ResultView = (typeof RESULT_VIEW_IDS)[number];

export const DEFAULT_RESULT_VIEW: ResultView = "overview";

/** A new experiment opens here: each question shows its verdicts as its cases finish. */
export const NEW_EXPERIMENT_RESULT_VIEW: ResultView = "questions";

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
];

export const isResultView = (value: string): value is ResultView =>
	RESULT_VIEW_IDS.some((viewId) => viewId === value);
