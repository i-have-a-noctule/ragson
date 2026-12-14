import { useBackendHealth } from "@/features/health";
import { primaryModifierLabel } from "@/shared/lib/platform";
import {
	AgentIcon,
	ChevronRightIcon,
	CommandIcon,
	GlobeIcon,
	type IconComponent,
	PanelLeftCloseIcon,
	PanelLeftOpenIcon,
	PlugIcon,
	ServerIcon,
} from "@/shared/ui/icons";
import { useSidebar } from "@/shared/ui/sidebar";
import type { McpHealth, SignalLevel } from "./console-signals";
import { SECTION_RAIL_ID } from "./SectionRail";
import type { SectionInfo } from "./sections";

interface ConnectionsHealth {
	healthy: number;
	total: number;
	level: SignalLevel;
}

interface WorkspaceBarProps {
	section: SectionInfo | undefined;
	modelsHealth: ConnectionsHealth | null;
	storageHealth: ConnectionsHealth | null;
	mcpHealth: McpHealth | null;
	onOpenSearch: () => void;
}

const BACKEND_LEVELS: Record<string, SignalLevel> = {
	ok: "ok",
	syncing: "busy",
	checking: "busy",
	degraded: "alert",
	down: "alert",
};

function HealthLed({
	Icon,
	label,
	detail,
	level,
}: {
	Icon: IconComponent;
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
	modelsHealth,
	storageHealth,
	mcpHealth,
	onOpenSearch,
}: WorkspaceBarProps) {
	const { toggleSidebar, isMobile, state } = useSidebar();
	const backend = useBackendHealth();
	const isExpanded = state === "expanded";
	const shortcutKey = primaryModifierLabel(navigator.userAgent);
	// On mobile the section rail is a top row, so there is nothing to collapse.
	const hasToggle = !isMobile;
	const toggleLabel = isExpanded ? "Collapse sidebar" : "Expand sidebar";
	const ToggleIcon = isExpanded ? PanelLeftCloseIcon : PanelLeftOpenIcon;
	return (
		<div className="workspace-bar">
			{hasToggle && (
				<button
					type="button"
					className="sidebar-toggle"
					onClick={toggleSidebar}
					aria-controls={SECTION_RAIL_ID}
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
				<ChevronRightIcon aria-hidden="true" />
				<span className="workspace-bar-section">{section?.label ?? ""}</span>
			</p>
			<ul className="health-leds" aria-label="System health">
				<HealthLed
					Icon={GlobeIcon}
					label="API"
					detail={backend.text}
					level={BACKEND_LEVELS[backend.state] ?? "idle"}
				/>
				{modelsHealth && (
					<HealthLed
						Icon={PlugIcon}
						label={`Models ${modelsHealth.healthy}/${modelsHealth.total}`}
						detail={`${modelsHealth.healthy} of ${modelsHealth.total} model connections working`}
						level={modelsHealth.level}
					/>
				)}
				{storageHealth && (
					<HealthLed
						Icon={ServerIcon}
						label={`Storage ${storageHealth.healthy}/${storageHealth.total}`}
						detail={`${storageHealth.healthy} of ${storageHealth.total} storage connections working`}
						level={storageHealth.level}
					/>
				)}
				{mcpHealth && (
					<HealthLed
						Icon={AgentIcon}
						label={mcpHealth.label}
						detail={mcpHealth.detail}
						level={mcpHealth.level}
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
				<CommandIcon aria-hidden="true" />
			</button>
		</div>
	);
}
