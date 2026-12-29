import {
	ClockIcon,
	DocumentIcon,
	GaugeIcon,
	Grid3x3Icon,
	type IconComponent,
	InfoIcon,
	LayoutGridIcon,
	Settings2Icon,
	TrophyIcon,
} from "@/shared/ui/icons";

export const RESULT_VIEW_IDS = [
	"overview",
	"scoreboard",
	"head_to_head",
	"latency",
	"categories",
	"questions",
	"setup",
	"details",
] as const;

export type ResultView = (typeof RESULT_VIEW_IDS)[number];

/** Every visit opens here, a new experiment too: the verdict, then live progress while it runs. */
export const DEFAULT_RESULT_VIEW: ResultView = "overview";

export const RESULT_VIEWS: readonly {
	id: ResultView;
	label: string;
	icon: IconComponent;
}[] = [
	{ id: "overview", label: "Overview", icon: TrophyIcon },
	{ id: "scoreboard", label: "Scoreboard", icon: GaugeIcon },
	{ id: "head_to_head", label: "Head to head", icon: Grid3x3Icon },
	{ id: "latency", label: "Latency", icon: ClockIcon },
	{ id: "categories", label: "Categories", icon: LayoutGridIcon },
	{ id: "questions", label: "Questions", icon: DocumentIcon },
	{ id: "setup", label: "Setup", icon: Settings2Icon },
	{ id: "details", label: "Details", icon: InfoIcon },
];

export const isResultView = (value: string): value is ResultView =>
	RESULT_VIEW_IDS.some((viewId) => viewId === value);
