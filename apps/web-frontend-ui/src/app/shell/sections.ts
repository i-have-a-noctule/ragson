import {
	Bot,
	Database,
	FlaskConical,
	Layers,
	type LucideIcon,
	Plug,
	ScrollText,
	Server,
	SlidersHorizontal,
} from "lucide-react";

export type SectionPath =
	| "/experiments"
	| "/knowledge-bases"
	| "/testsets"
	| "/strategies"
	| "/providers"
	| "/infrastructure"
	| "/prompts"
	| "/mcp";

export type SectionGroup = "Run" | "Data" | "Configure" | "Agents";

export interface SectionInfo {
	path: SectionPath;
	label: string;
	description: string;
	group: SectionGroup;
	shortcutKey: string;
	Icon: LucideIcon;
}

export const SECTIONS: SectionInfo[] = [
	{
		path: "/experiments",
		label: "Experiments",
		description: "Compare architectures",
		group: "Run",
		shortcutKey: "1",
		Icon: FlaskConical,
	},
	{
		path: "/knowledge-bases",
		label: "Knowledge bases",
		description: "Indexed documents",
		group: "Data",
		shortcutKey: "2",
		Icon: Layers,
	},
	{
		path: "/testsets",
		label: "Test sets",
		description: "Test cases to score",
		group: "Data",
		shortcutKey: "3",
		Icon: Database,
	},
	{
		path: "/strategies",
		label: "Architectures",
		description: "RAG pipelines to tune",
		group: "Configure",
		shortcutKey: "4",
		Icon: SlidersHorizontal,
	},
	{
		path: "/providers",
		label: "Models",
		description: "LLMs & embeddings",
		group: "Configure",
		shortcutKey: "5",
		Icon: Plug,
	},
	{
		path: "/infrastructure",
		label: "Storage",
		description: "Vector, lexical & graph stores",
		group: "Configure",
		shortcutKey: "6",
		Icon: Server,
	},
	{
		path: "/prompts",
		label: "Prompts",
		description: "Answer approaches",
		group: "Configure",
		shortcutKey: "8",
		Icon: ScrollText,
	},
	{
		path: "/mcp",
		label: "MCP",
		description: "Connect coding agents",
		group: "Agents",
		shortcutKey: "7",
		Icon: Bot,
	},
];

export interface SectionGroupInfo {
	label: SectionGroup;
	sections: SectionInfo[];
}

export const groupedSections = (
	sections: SectionInfo[],
): SectionGroupInfo[] => {
	const groups: SectionGroupInfo[] = [];
	for (const section of sections) {
		const lastGroup = groups[groups.length - 1];
		if (lastGroup?.label === section.group) {
			lastGroup.sections.push(section);
		} else {
			groups.push({ label: section.group, sections: [section] });
		}
	}
	return groups;
};

export const sectionOf = (pathname: string): SectionInfo | undefined =>
	SECTIONS.find(
		(section) =>
			pathname === section.path || pathname.startsWith(`${section.path}/`),
	);

export const sectionForShortcut = (key: string) =>
	SECTIONS.find((section) => section.shortcutKey === key);
