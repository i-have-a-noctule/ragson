import { useLocation, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useCallback, useState } from "react";

import { isStandaloneAuthPath } from "@/features/auth";
import { ExperimentSettings } from "@/features/experiments";
import { useKeyboardShortcuts } from "@/shared/hooks/useKeyboardShortcuts";
import { SidebarInset, SidebarProvider } from "@/shared/ui/sidebar";
import { CommandPalette } from "./CommandPalette";
import { ContextColumn } from "./ContextColumn";
import { useRailExpanded } from "./rail-state";
import { SectionRail } from "./SectionRail";
import {
	type SectionInfo,
	type SectionPath,
	sectionForShortcut,
	sectionOf,
} from "./sections";
import { useConsoleSignals } from "./useConsoleSignals";
import { WorkspaceBar } from "./WorkspaceBar";

interface ContextPanel {
	label: string;
	content: ReactNode;
}

const CONTEXT_PANELS: Partial<Record<SectionPath, ContextPanel>> = {
	"/experiments": {
		label: "Experiment providers",
		content: <ExperimentSettings />,
	},
};

/** The gate screens (setup, sign-in) render alone, so the shell's list queries never start before sign-in. */
export function AppShell({ children }: { children: ReactNode }) {
	const { pathname } = useLocation();
	if (isStandaloneAuthPath(pathname)) return <>{children}</>;
	return <ConsoleShell>{children}</ConsoleShell>;
}

function ConsoleShell({ children }: { children: ReactNode }) {
	const navigate = useNavigate();
	const { pathname } = useLocation();
	const section = sectionOf(pathname);
	const contextPanel = section ? CONTEXT_PANELS[section.path] : undefined;
	const [isSearchOpen, setIsSearchOpen] = useState(false);
	const { isExpanded: isRailExpanded, setExpanded: setRailExpanded } =
		useRailExpanded();
	const { signals, running, modelsHealth, storageHealth } = useConsoleSignals();

	const showSection = useCallback(
		(nextSection: SectionInfo) => void navigate({ to: nextSection.path }),
		[navigate],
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

	return (
		// The provider's open state is the section rail's, so its toggle and ⌘B collapse the rail.
		<SidebarProvider
			open={isRailExpanded}
			onOpenChange={setRailExpanded}
			style={{
				"--sidebar-width": "var(--context-width)",
				"--rail-width": isRailExpanded
					? "var(--rail-width-expanded)"
					: "var(--rail-width-collapsed)",
			}}
		>
			<SectionRail
				section={section}
				isExpanded={isRailExpanded}
				signals={signals}
				running={running}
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
					modelsHealth={modelsHealth}
					storageHealth={storageHealth}
					onOpenSearch={openSearch}
				/>
				<div className="workspace">{children}</div>
			</SidebarInset>
			<CommandPalette
				isOpen={isSearchOpen}
				onOpenChange={setIsSearchOpen}
				onSectionChange={showSection}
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
