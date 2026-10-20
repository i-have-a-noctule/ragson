import {
	Database,
	FlaskConical,
	History,
	Layers,
	type LucideIcon,
	MessageSquareText,
	Plug,
	Server,
	SlidersHorizontal,
} from "lucide-react";

export type SectionPath =
	| "/playground"
	| "/knowledge-bases"
	| "/history"
	| "/providers"
	| "/strategies"
	| "/infrastructure"
	| "/datasets"
	| "/experiments";

export interface SectionInfo {
	path: SectionPath;
	label: string;
	shortcutKey: string;
	Icon: LucideIcon;
}

export const SECTIONS: SectionInfo[] = [
	{
		path: "/playground",
		label: "Playground",
		shortcutKey: "1",
		Icon: MessageSquareText,
	},
	{
		path: "/knowledge-bases",
		label: "Knowledge bases",
		shortcutKey: "2",
		Icon: Layers,
	},
	{ path: "/history", label: "History", shortcutKey: "3", Icon: History },
	{ path: "/providers", label: "Providers", shortcutKey: "4", Icon: Plug },
	{
		path: "/strategies",
		label: "Settings",
		shortcutKey: "5",
		Icon: SlidersHorizontal,
	},
	{
		path: "/infrastructure",
		label: "Infrastructure",
		shortcutKey: "6",
		Icon: Server,
	},
	{ path: "/datasets", label: "Datasets", shortcutKey: "7", Icon: Database },
	{
		path: "/experiments",
		label: "Experiments",
		shortcutKey: "8",
		Icon: FlaskConical,
	},
];

export const sectionOf = (pathname: string): SectionInfo | undefined =>
	SECTIONS.find(
		(section) =>
			pathname === section.path || pathname.startsWith(`${section.path}/`),
	);

export const sectionForShortcut = (key: string) =>
	SECTIONS.find((section) => section.shortcutKey === key);
