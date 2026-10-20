import { Search } from "lucide-react";
import type { ReactNode } from "react";

import { useBackendHealth } from "@/features/health";
import { searchShortcutLabel } from "@/shared/lib/platform";
import { useSidebar } from "@/shared/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { SECTIONS, type SectionInfo } from "./sections";

interface SectionRailProps {
	section: SectionInfo | undefined;
	onSectionChange: (section: SectionInfo) => void;
	onOpenSearch: () => void;
}

function RailTooltip({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	const { isMobile } = useSidebar();
	return (
		<Tooltip>
			<TooltipTrigger asChild>{children}</TooltipTrigger>
			<TooltipContent side={isMobile ? "bottom" : "right"}>
				{label}
			</TooltipContent>
		</Tooltip>
	);
}

export function SectionRail({
	section,
	onSectionChange,
	onOpenSearch,
}: SectionRailProps) {
	const health = useBackendHealth();
	const activeIndex = SECTIONS.findIndex(
		(candidate) => candidate.path === section?.path,
	);
	const shortcutLabel = searchShortcutLabel(navigator.userAgent);
	return (
		<nav className="rail" aria-label="Sections">
			<div className="rail-brand" data-state={health.state}>
				<RailTooltip label={`Ragson, ${health.text.toLowerCase()}`}>
					<a className="rail-logo" href="/" aria-label="Ragson, home">
						<img src="/icon-192.png" alt="" width="192" height="192" />
						<span className="rail-health" aria-hidden="true" />
					</a>
				</RailTooltip>
				<p className="sr-only" role="status">
					{health.text}
				</p>
			</div>
			<RailTooltip label={`Search runs and settings, ${shortcutLabel}`}>
				<button
					type="button"
					className="rail-item"
					aria-label="Search runs and settings"
					aria-keyshortcuts="Meta+K Control+K"
					onClick={onOpenSearch}
				>
					<Search aria-hidden="true" />
				</button>
			</RailTooltip>
			<div className="rail-sections" style={{ "--active-index": activeIndex }}>
				<span className="rail-thumb" aria-hidden="true" />
				{SECTIONS.map((candidate) => (
					<RailTooltip
						key={candidate.path}
						label={`${candidate.label}, press ${candidate.shortcutKey}`}
					>
						<button
							type="button"
							className="rail-item"
							aria-label={candidate.label}
							aria-current={
								candidate.path === section?.path ? "page" : undefined
							}
							aria-keyshortcuts={candidate.shortcutKey}
							onClick={() => onSectionChange(candidate)}
						>
							<candidate.Icon aria-hidden="true" />
						</button>
					</RailTooltip>
				))}
			</div>
		</nav>
	);
}
