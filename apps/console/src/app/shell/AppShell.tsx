import {
	useLocation,
	useNavigate,
	useRouterState,
} from "@tanstack/react-router";
import { type ReactNode, useCallback, useState } from "react";

import { rendersWithoutShell } from "@/features/auth";
import { AgentActivityPill } from "@/features/mcp";
import { useKeyboardShortcuts } from "@/shared/hooks/useKeyboardShortcuts";
import { SidebarInset, SidebarProvider } from "@/shared/ui/sidebar";
import { CommandPalette } from "./CommandPalette";
import { useRailExpanded } from "./rail-state";
import { SectionRail } from "./SectionRail";
import { type SectionInfo, sectionForShortcut, sectionOf } from "./sections";
import { useConsoleSignals } from "./useConsoleSignals";
import { WorkspaceBar } from "./WorkspaceBar";

/**
 * The gate screens (setup, sign-in, welcome) and the session check of a full page load render alone,
 * so the shell's list queries never start before the console opens.
 */
export function AppShell({ children }: { children: ReactNode }) {
	const { pathname } = useLocation();
	const isCheckingSession = useRouterState({
		select: (state) => state.matches[0]?.status !== "success",
	});
	if (isCheckingSession || rendersWithoutShell(pathname))
		return <>{children}</>;
	return <ConsoleShell>{children}</ConsoleShell>;
}

function ConsoleShell({ children }: { children: ReactNode }) {
	const navigate = useNavigate();
	const { pathname } = useLocation();
	const section = sectionOf(pathname);
	const [isSearchOpen, setIsSearchOpen] = useState(false);
	const { isExpanded: isRailExpanded, setExpanded: setRailExpanded } =
		useRailExpanded();
	const { signals, running, modelsHealth, storageHealth, mcpHealth } =
		useConsoleSignals();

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
			<SidebarInset className="min-w-0">
				<WorkspaceBar
					section={section}
					modelsHealth={modelsHealth}
					storageHealth={storageHealth}
					mcpHealth={mcpHealth}
					onOpenSearch={openSearch}
				/>
				<div className="workspace">{children}</div>
			</SidebarInset>
			<CommandPalette
				isOpen={isSearchOpen}
				onOpenChange={setIsSearchOpen}
				onSectionChange={showSection}
				onOpenExperiment={(experimentId) =>
					void navigate({
						to: "/experiments/$experimentId",
						params: { experimentId },
					})
				}
			/>
			<AgentActivityPill />
		</SidebarProvider>
	);
}
