import {
	AgentIcon,
	DatabaseIcon,
	FlaskIcon,
	type IconComponent,
	LayersIcon,
	PlugIcon,
	ScrollTextIcon,
	ServerIcon,
	SlidersIcon,
} from "@/shared/ui/icons";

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
	Icon: IconComponent;
}

export const SECTIONS: SectionInfo[] = [
	{
		path: "/experiments",
		label: "Experiments",
		description: "Compare architectures",
		group: "Run",
		shortcutKey: "1",
		Icon: FlaskIcon,
	},
	{
		path: "/knowledge-bases",
		label: "Knowledge bases",
		description: "Indexed documents",
		group: "Data",
		shortcutKey: "2",
		Icon: LayersIcon,
	},
	{
		path: "/testsets",
		label: "Test sets",
		description: "Test cases to score",
		group: "Data",
		shortcutKey: "3",
		Icon: DatabaseIcon,
	},
	{
		path: "/strategies",
		label: "Architectures",
		description: "RAG pipelines to tune",
		group: "Configure",
		shortcutKey: "4",
		Icon: SlidersIcon,
	},
	{
		path: "/providers",
		label: "Models",
		description: "LLMs & embeddings",
		group: "Configure",
		shortcutKey: "5",
		Icon: PlugIcon,
	},
	{
		path: "/infrastructure",
		label: "Storage",
		description: "Vector, lexical & graph stores",
		group: "Configure",
		shortcutKey: "6",
		Icon: ServerIcon,
	},
	{
		path: "/prompts",
		label: "Prompts",
		description: "Answer approaches and evaluators",
		group: "Configure",
		shortcutKey: "8",
		Icon: ScrollTextIcon,
	},
	{
		path: "/mcp",
		label: "MCP",
		description: "Connect coding agents",
		group: "Agents",
		shortcutKey: "7",
		Icon: AgentIcon,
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
