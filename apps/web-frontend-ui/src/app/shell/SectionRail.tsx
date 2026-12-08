import { Link } from "@tanstack/react-router";
import { Activity, FlaskConical, Search } from "lucide-react";
import type { ReactNode } from "react";

import { AccountMenu } from "@/features/auth";
import { useBackendHealth } from "@/features/health";
import { searchShortcutLabel } from "@/shared/lib/platform";
import { useSidebar } from "@/shared/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import type { SectionSignal } from "./console-signals";
import {
	groupedSections,
	SECTIONS,
	type SectionInfo,
	type SectionPath,
} from "./sections";
import type { RunningExperiment } from "./useConsoleSignals";

export const SECTION_RAIL_ID = "section-rail";

interface SectionRailProps {
	section: SectionInfo | undefined;
	isExpanded: boolean;
	signals: Partial<Record<SectionPath, SectionSignal>>;
	running: RunningExperiment[];
	onSectionChange: (section: SectionInfo) => void;
	onOpenSearch: () => void;
}

// Labels are visible while the rail is expanded, so the tooltip only names icons shown on their own.
function RailTooltip({
	label,
	isLabelVisible,
	children,
}: {
	label: string;
	isLabelVisible: boolean;
	children: ReactNode;
}) {
	const { isMobile } = useSidebar();
	if (isLabelVisible && !isMobile) return children;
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
	isExpanded,
	signals,
	running,
	onSectionChange,
	onOpenSearch,
}: SectionRailProps) {
	const health = useBackendHealth();
	const shortcutLabel = searchShortcutLabel(navigator.userAgent);
	return (
		<nav
			id={SECTION_RAIL_ID}
			className="rail"
			aria-label="Sections"
			data-state={isExpanded ? "expanded" : "collapsed"}
		>
			<div className="rail-brand" data-state={health.state}>
				<RailTooltip
					label={`Ragson, ${health.text.toLowerCase()}`}
					isLabelVisible={isExpanded}
				>
					<a className="rail-logo" href="/" aria-label="Ragson, home">
						<span className="rail-logo-mark">
							<img
								src="/brand/logo/ragson-mark.svg"
								alt=""
								width="256"
								height="158"
							/>
							<span className="rail-health" aria-hidden="true" />
						</span>
						<span className="rail-label rail-brand-text" aria-hidden="true">
							<img
								className="rail-brand-wordmark"
								src="/brand/logo/ragson-wordmark-white.svg"
								alt=""
								width="481"
								height="119"
							/>
							<span className="rail-brand-status">{health.text}</span>
						</span>
					</a>
				</RailTooltip>
				<p className="sr-only" role="status">
					{health.text}
				</p>
			</div>
			<RailTooltip
				label={`Search or run a command, ${shortcutLabel}`}
				isLabelVisible={isExpanded}
			>
				<button
					type="button"
					className="rail-item rail-search"
					aria-keyshortcuts="Meta+K Control+K"
					onClick={onOpenSearch}
				>
					<Search aria-hidden="true" />
					<span className="rail-label">Search</span>
					<span className="rail-shortcut" aria-hidden="true">
						{shortcutLabel}
					</span>
				</button>
			</RailTooltip>
			{groupedSections(SECTIONS).map((group) => (
				<section
					key={group.label}
					className="rail-group"
					aria-labelledby={`rail-group-${group.label}`}
				>
					<h2 className="rail-group-label" id={`rail-group-${group.label}`}>
						{group.label}
					</h2>
					{group.sections.map((candidate) => {
						const signal = signals[candidate.path];
						const tooltip = [
							candidate.label,
							signal?.line,
							`press ${candidate.shortcutKey}`,
						]
							.filter(Boolean)
							.join(", ");
						return (
							<RailTooltip
								key={candidate.path}
								label={tooltip}
								isLabelVisible={isExpanded}
							>
								<button
									type="button"
									className="rail-item"
									aria-current={
										candidate.path === section?.path ? "page" : undefined
									}
									aria-keyshortcuts={candidate.shortcutKey}
									onClick={() => onSectionChange(candidate)}
								>
									<candidate.Icon aria-hidden="true" />
									<span className="rail-label rail-text">
										<span className="rail-name">{candidate.label}</span>
										{signal?.attention ? (
											<span className="rail-status" data-level={signal.level}>
												<span
													className="signal-led"
													data-level={signal.level}
													aria-hidden="true"
												/>
												{signal.line}
											</span>
										) : (
											<span className="rail-status">
												{candidate.description}
											</span>
										)}
									</span>
									{signal && (
										<span
											className="rail-label rail-count"
											data-level={signal.attention ? signal.level : undefined}
										>
											{signal.count}
										</span>
									)}
									{signal && signal.level !== "ok" && (
										<span
											className="signal-led"
											data-level={signal.level}
											aria-hidden="true"
										/>
									)}
								</button>
							</RailTooltip>
						);
					})}
				</section>
			))}
			{running.length > 0 && (
				<section className="rail-running" aria-labelledby="rail-running-title">
					<h2 className="rail-group-label" id="rail-running-title">
						<Activity aria-hidden="true" />
						Running now
					</h2>
					{running.map((experiment) => (
						<RailTooltip
							key={experiment.experimentId}
							label={`${experiment.name}, running`}
							isLabelVisible={isExpanded}
						>
							<Link
								className="rail-job"
								to="/experiments/$experimentId"
								params={{ experimentId: experiment.experimentId }}
							>
								<span className="rail-job-icon">
									<FlaskConical aria-hidden="true" />
								</span>
								<span className="rail-label rail-text">
									<span className="rail-name">{experiment.name}</span>
									<span className="rail-status">Running</span>
								</span>
								<span className="rail-job-track" aria-hidden="true" />
							</Link>
						</RailTooltip>
					))}
				</section>
			)}
			<AccountMenu isLabelVisible={isExpanded} />
		</nav>
	);
}
