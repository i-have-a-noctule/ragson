import { PanelLeft } from "lucide-react";
import { primaryModifierLabel } from "@/shared/lib/platform";
import { useSidebar } from "@/shared/ui/sidebar";
import type { SectionInfo } from "./sections";

interface WorkspaceBarProps {
	section: SectionInfo | undefined;
	contextLabel: string | null;
}

export function WorkspaceBar({ section, contextLabel }: WorkspaceBarProps) {
	const { toggleSidebar, isMobile, state, openMobile } = useSidebar();
	const isExpanded = isMobile ? openMobile : state === "expanded";
	const shortcutKey = primaryModifierLabel(navigator.userAgent);
	return (
		<div className="workspace-bar">
			{contextLabel && (
				<button
					type="button"
					className="sidebar-toggle"
					onClick={toggleSidebar}
					aria-expanded={isExpanded}
					aria-label={
						isExpanded
							? `Hide ${contextLabel.toLowerCase()}`
							: `Show ${contextLabel.toLowerCase()}`
					}
					title={`Toggle ${contextLabel.toLowerCase()} (${shortcutKey} + B)`}
				>
					<PanelLeft aria-hidden="true" />
				</button>
			)}
			<p className="workspace-bar-title">
				<span>Ragson</span>
				<span aria-hidden="true">/</span>
				<span className="workspace-bar-section">{section?.label ?? ""}</span>
			</p>
		</div>
	);
}
