import { Link } from "@tanstack/react-router";
import { AccountMenu } from "@/features/auth";
import { useBackendHealth } from "@/features/health";
import { CodingAgentMark } from "@/features/mcp";
import { searchShortcutLabel } from "@/shared/lib/platform";
import {
	ActivityIcon,
	DatabaseIcon,
	FlaskIcon,
	SearchIcon,
} from "@/shared/ui/icons";
import type { RunningJob, SectionSignal } from "./console-signals";
import { OnboardingBlock } from "./OnboardingBlock";
import { RailTooltip } from "./RailTooltip";
import {
	groupedSections,
	SECTIONS,
	type SectionInfo,
	type SectionPath,
} from "./sections";

export const SECTION_RAIL_ID = "section-rail";

function RunningJobBody({ job }: { job: RunningJob }) {
	const Icon = job.kind === "experiment" ? FlaskIcon : DatabaseIcon;
	return (
		<>
			<span className="rail-job-icon">
				<Icon aria-hidden="true" />
			</span>
			<span className="rail-label rail-text">
				<span className="rail-name">{job.name}</span>
				<span className="rail-status">Running</span>
			</span>
			<span className="rail-job-track" aria-hidden="true" />
		</>
	);
}

function RunningJobLink({ job }: { job: RunningJob }) {
	if (job.kind === "experiment")
		return (
			<Link
				className="rail-job"
				to="/experiments/$experimentId"
				params={{ experimentId: job.id }}
			>
				<RunningJobBody job={job} />
			</Link>
		);
	return (
		<Link
			className="rail-job"
			to="/testsets/generate"
			search={{ generationId: job.id }}
		>
			<RunningJobBody job={job} />
		</Link>
	);
}

interface SectionRailProps {
	section: SectionInfo | undefined;
	isExpanded: boolean;
	signals: Partial<Record<SectionPath, SectionSignal>>;
	running: RunningJob[];
	onSectionChange: (section: SectionInfo) => void;
	onOpenSearch: () => void;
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
					<a
						className="rail-logo"
						href="/"
						aria-label={`Ragson home, ${health.text}`}
					>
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
					<SearchIcon aria-hidden="true" />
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
									{candidate.path === "/mcp" ? (
										<CodingAgentMark />
									) : (
										<candidate.Icon aria-hidden="true" />
									)}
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
									{signal && (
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
			<OnboardingBlock isExpanded={isExpanded} />
			{running.length > 0 && (
				<section className="rail-running" aria-labelledby="rail-running-title">
					<h2 className="rail-group-label" id="rail-running-title">
						<ActivityIcon aria-hidden="true" />
						Running now
					</h2>
					{running.map((job) => (
						<RailTooltip
							key={`${job.kind}-${job.id}`}
							label={`${job.name}, running`}
							isLabelVisible={isExpanded}
						>
							<RunningJobLink job={job} />
						</RailTooltip>
					))}
				</section>
			)}
			<AccountMenu isLabelVisible={isExpanded} />
		</nav>
	);
}
