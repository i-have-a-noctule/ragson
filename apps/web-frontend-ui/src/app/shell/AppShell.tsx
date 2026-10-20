import { useLocation, useNavigate, useSearch } from "@tanstack/react-router";
import {
	type CSSProperties,
	type ReactNode,
	useCallback,
	useEffect,
	useState,
} from "react";

import { ExperimentSettings } from "@/features/experiments";
import {
	chosenStrategiesOf,
	type PlaygroundSearch,
	PlaygroundSettings,
} from "@/features/playground";
import {
	ParameterSettings,
	type StrategyName,
	useStrategyParameters,
} from "@/features/strategies";
import { useKeyboardShortcuts } from "@/shared/hooks/useKeyboardShortcuts";
import { toggled } from "@/shared/lib/set-membership";
import { SidebarInset, SidebarProvider } from "@/shared/ui/sidebar";
import { CommandPalette } from "./CommandPalette";
import { ContextColumn } from "./ContextColumn";
import { SectionRail } from "./SectionRail";
import {
	type SectionInfo,
	type SectionPath,
	sectionForShortcut,
	sectionOf,
} from "./sections";
import { WorkspaceBar } from "./WorkspaceBar";

const CONTEXT_COLUMN_WIDTH: CSSProperties = {
	"--sidebar-width": "var(--context-width)",
};

interface ContextPanel {
	label: string;
	content: ReactNode;
}

const CONTEXT_PANELS: Partial<Record<SectionPath, ContextPanel>> = {
	"/playground": { label: "Run settings", content: <PlaygroundSettings /> },
	"/strategies": { label: "Parameter list", content: <ParameterSettings /> },
	"/experiments": {
		label: "Experiment providers",
		content: <ExperimentSettings />,
	},
};

// Leaving the playground drops its choices from the URL, so the shell keeps the last ones for the way back.
function useRememberedPlaygroundSearch() {
	const currentSearch = useSearch({ from: "/playground", shouldThrow: false });
	const [rememberedSearch, setRememberedSearch] = useState<PlaygroundSearch>(
		{},
	);
	useEffect(() => {
		if (currentSearch) setRememberedSearch(currentSearch);
	}, [currentSearch]);
	return {
		playgroundSearch: currentSearch ?? rememberedSearch,
		isOnPlayground: currentSearch !== undefined,
		setRememberedSearch,
	};
}

export function AppShell({ children }: { children: ReactNode }) {
	const navigate = useNavigate();
	const { pathname } = useLocation();
	const section = sectionOf(pathname);
	const contextPanel = section ? CONTEXT_PANELS[section.path] : undefined;
	const [isSearchOpen, setIsSearchOpen] = useState(false);
	const { unavailableStrategies } = useStrategyParameters();
	const { playgroundSearch, isOnPlayground, setRememberedSearch } =
		useRememberedPlaygroundSearch();
	const selectedStrategies = new Set(
		[...chosenStrategiesOf(playgroundSearch)].filter(
			(strategy) => !unavailableStrategies.has(strategy),
		),
	);

	const showSection = useCallback(
		(nextSection: SectionInfo) => {
			if (nextSection.path === "/playground") {
				void navigate({ to: "/playground", search: playgroundSearch });
				return;
			}
			void navigate({ to: nextSection.path });
		},
		[navigate, playgroundSearch],
	);

	const openSearch = useCallback(() => setIsSearchOpen(true), []);
	const showSectionForKey = useCallback(
		(key: string) => {
			const shortcutSection = sectionForShortcut(key);
			if (shortcutSection) showSection(shortcutSection);
		},
		[showSection],
	);
	useKeyboardShortcuts(openSearch, showSectionForKey);

	const toggleStrategy = (strategy: StrategyName, isSelected: boolean) => {
		const nextSearch = {
			...playgroundSearch,
			strategies: toggled(
				chosenStrategiesOf(playgroundSearch),
				strategy,
				isSelected,
			),
		};
		if (isOnPlayground) {
			void navigate({ to: "/playground", search: nextSearch, replace: true });
		} else {
			setRememberedSearch(nextSearch);
		}
	};

	return (
		<SidebarProvider style={CONTEXT_COLUMN_WIDTH}>
			<SectionRail
				section={section}
				onSectionChange={showSection}
				onOpenSearch={openSearch}
			/>
			{contextPanel && (
				<ContextColumn label={contextPanel.label}>
					{contextPanel.content}
				</ContextColumn>
			)}
			<SidebarInset className="min-w-0">
				<WorkspaceBar
					section={section}
					contextLabel={contextPanel?.label ?? null}
				/>
				<div className="workspace">{children}</div>
			</SidebarInset>
			<CommandPalette
				isOpen={isSearchOpen}
				selectedStrategies={selectedStrategies}
				unavailableStrategies={unavailableStrategies}
				onOpenChange={setIsSearchOpen}
				onSectionChange={showSection}
				onStrategyToggle={toggleStrategy}
				onOpenExecution={(executionId) =>
					void navigate({
						to: "/history/$executionId",
						params: { executionId },
					})
				}
			/>
		</SidebarProvider>
	);
}
