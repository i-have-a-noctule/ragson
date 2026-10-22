import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { primaryModifierLabel } from "@/shared/lib/platform";
import { useSidebar } from "@/shared/ui/sidebar";
import { SECTION_RAIL_ID } from "./SectionRail";
import type { SectionInfo } from "./sections";

interface WorkspaceBarProps {
	section: SectionInfo | undefined;
	contextLabel: string | null;
}

// On desktop the toggle collapses the section rail; on mobile the rail is a top row, so it opens the context column instead.
function toggleLabelOf(
	isMobile: boolean,
	isExpanded: boolean,
	contextLabel: string | null,
) {
	if (isMobile) {
		const panel = contextLabel?.toLowerCase() ?? "";
		return isExpanded ? `Hide ${panel}` : `Show ${panel}`;
	}
	return isExpanded ? "Collapse sidebar" : "Expand sidebar";
}

export function WorkspaceBar({ section, contextLabel }: WorkspaceBarProps) {
	const { toggleSidebar, isMobile, state, openMobile } = useSidebar();
	const isExpanded = isMobile ? openMobile : state === "expanded";
	const shortcutKey = primaryModifierLabel(navigator.userAgent);
	const hasToggle = !isMobile || contextLabel !== null;
	const toggleLabel = toggleLabelOf(isMobile, isExpanded, contextLabel);
	const ToggleIcon = isExpanded ? PanelLeftClose : PanelLeftOpen;
	return (
		<div className="workspace-bar">
			{hasToggle && (
				<button
					type="button"
					className="sidebar-toggle"
					onClick={toggleSidebar}
					aria-controls={isMobile ? undefined : SECTION_RAIL_ID}
					aria-expanded={isExpanded}
					aria-label={toggleLabel}
					title={`${toggleLabel} (${shortcutKey} + B)`}
				>
					<ToggleIcon aria-hidden="true" />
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
