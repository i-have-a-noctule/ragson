import {
	ChevronRight,
	Command,
	Globe,
	type LucideIcon,
	PanelLeftClose,
	PanelLeftOpen,
	Plug,
	Server,
} from "lucide-react";

import { AccountMenu } from "@/features/auth";
import { useBackendHealth } from "@/features/health";
import { primaryModifierLabel } from "@/shared/lib/platform";
import { useSidebar } from "@/shared/ui/sidebar";
import type { SignalLevel } from "./console-signals";
import { SECTION_RAIL_ID } from "./SectionRail";
import type { SectionInfo } from "./sections";

interface ConnectionsHealth {
	healthy: number;
	total: number;
	level: SignalLevel;
}

interface WorkspaceBarProps {
	section: SectionInfo | undefined;
	contextLabel: string | null;
	modelsHealth: ConnectionsHealth | null;
	storageHealth: ConnectionsHealth | null;
	onOpenSearch: () => void;
}

const BACKEND_LEVELS: Record<string, SignalLevel> = {
	ok: "ok",
	syncing: "busy",
	checking: "busy",
	degraded: "alert",
	down: "alert",
};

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

function HealthLed({
	Icon,
	label,
	detail,
	level,
}: {
	Icon: LucideIcon;
	label: string;
	detail: string;
	level: SignalLevel;
}) {
	return (
		<li className="health-led" title={detail}>
			<Icon aria-hidden="true" />
			<span>{label}</span>
			<span className="signal-led" data-level={level} aria-hidden="true" />
			<span className="sr-only">{detail}</span>
		</li>
	);
}

export function WorkspaceBar({
	section,
	contextLabel,
	modelsHealth,
	storageHealth,
	onOpenSearch,
}: WorkspaceBarProps) {
	const { toggleSidebar, isMobile, state, openMobile } = useSidebar();
	const backend = useBackendHealth();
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
				{section && (
					<section.Icon className="workspace-bar-icon" aria-hidden="true" />
				)}
				<span>{section?.group ?? "Ragson"}</span>
				<ChevronRight aria-hidden="true" />
				<span className="workspace-bar-section">{section?.label ?? ""}</span>
			</p>
			<ul className="health-leds" aria-label="System health">
				<HealthLed
					Icon={Globe}
					label="API"
					detail={backend.text}
					level={BACKEND_LEVELS[backend.state] ?? "idle"}
				/>
				{modelsHealth && (
					<HealthLed
						Icon={Plug}
						label={`Models ${modelsHealth.healthy}/${modelsHealth.total}`}
						detail={`${modelsHealth.healthy} of ${modelsHealth.total} model connections working`}
						level={modelsHealth.level}
					/>
				)}
				{storageHealth && (
					<HealthLed
						Icon={Server}
						label={`Storage ${storageHealth.healthy}/${storageHealth.total}`}
						detail={`${storageHealth.healthy} of ${storageHealth.total} storage connections working`}
						level={storageHealth.level}
					/>
				)}
			</ul>
			<button
				type="button"
				className="sidebar-toggle"
				aria-label="Open command palette"
				title={`Open command palette (${shortcutKey} + K)`}
				onClick={onOpenSearch}
			>
				<Command aria-hidden="true" />
			</button>
			<AccountMenu />
		</div>
	);
}
