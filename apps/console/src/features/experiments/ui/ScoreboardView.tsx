import { Fragment } from "react";
import { useStrategyDirectory } from "@/features/strategies";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { LoopCard } from "@/shared/ui/explainer/LoopCard";
import {
	InfoIcon,
	ListOrderedIcon,
	PlayIcon,
	SlidersIcon,
} from "@/shared/ui/icons";
import { Meter, Panel, PanelGrid } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type { ContenderIdentity } from "../model/contender-identity";
import { contenderLabelOf } from "../model/contender-labels";
import { evaluatorsOf } from "../model/custom-metrics";
import { estimatedContendersOf } from "../model/estimated-cost";
import type { Experiment, MetricSummary } from "../model/experiment-types";
import {
	bestContenderOf,
	columnValue,
	formatColumnValue,
	isUnitInterval,
	type ScoreboardColumn,
	summaryOf,
	visibleGroups,
} from "../model/scoreboard-columns";
import { ContenderIdentityCell } from "./ContenderIdentityCell";
import { EstimatedCostNote } from "./EstimatedCostNote";
import { METRIC_EXPLAINER_TITLE } from "./MetricExplainerDrawer";
import { columnLoopOf } from "./metric-loops";
import { VerdictLoopLabel } from "./VerdictLoopLabel";

const FIRST_EXPLAINED_METRIC = "correctness_probability";

function coverageText(summary: MetricSummary) {
	return summary.total_count == null
		? `${formatInt(summary.sample_count)} scored`
		: `${formatInt(summary.sample_count)} / ${formatInt(summary.total_count)} scored`;
}

function scoreTooltip(
	scoreColumn: ScoreboardColumn,
	summary: MetricSummary,
	isCostEstimated: boolean,
) {
	if (scoreColumn.statistic !== "mean") return coverageText(summary);
	const low = formatColumnValue(
		scoreColumn,
		summary.confidence_interval_low,
		isCostEstimated,
	);
	const high = formatColumnValue(
		scoreColumn,
		summary.confidence_interval_high,
		isCostEstimated,
	);
	return `95% confidence interval: ${low} to ${high}. ${coverageText(summary)}.`;
}

function ScoreCell({
	scoreColumn,
	summary,
	isBest,
	isCostEstimated,
}: {
	scoreColumn: ScoreboardColumn;
	summary: MetricSummary | undefined;
	isBest: boolean;
	isCostEstimated: boolean;
}) {
	const value = columnValue(scoreColumn, summary);
	if (value === null || !summary) return <span className="muted">n/a</span>;
	const formatted = formatColumnValue(scoreColumn, value, isCostEstimated);
	const tooltip = scoreTooltip(scoreColumn, summary, isCostEstimated);
	if (!isUnitInterval(scoreColumn))
		return (
			<span
				className="metric-value mc-mono"
				data-best={isBest || undefined}
				title={tooltip}
			>
				{formatted}
			</span>
		);
	return (
		<span
			className="experiment-meter-cell"
			data-best={isBest || undefined}
			title={tooltip}
		>
			<Meter fraction={value} label={tooltip} isBest={isBest} />
			<span className="mc-mono">{formatted}</span>
		</span>
	);
}

/** A column name that plays its loop; the loop card is the tooltip of the info button too. */
function ScoreColumnHead({
	scoreColumn,
	onExplain,
}: {
	scoreColumn: ScoreboardColumn;
	onExplain: (metric: string) => void;
}) {
	return (
		<LoopCard
			loop={columnLoopOf(scoreColumn)}
			note="Select the info button for the full explanation."
		>
			<TableHead scope="col">
				<span className="score-head">
					<span className="score-head-label">{scoreColumn.label}</span>
					<Button
						type="button"
						variant="icon"
						className="metric-info-button"
						aria-label={`How ${scoreColumn.label} works`}
						onClick={() => onExplain(scoreColumn.metric)}
					>
						<InfoIcon aria-hidden="true" />
					</Button>
				</span>
			</TableHead>
		</LoopCard>
	);
}

export function ScoreboardView({
	experiment,
	names,
	identities,
	onExplain,
}: {
	experiment: Experiment;
	names: ReadonlyMap<string, string>;
	identities: ReadonlyMap<string, ContenderIdentity>;
	onExplain: (metric: string) => void;
}) {
	const directory = useStrategyDirectory();
	const scorecards = experiment.scorecards ?? [];
	const groups = visibleGroups(scorecards, evaluatorsOf(experiment));
	if (groups.length === 0)
		return (
			<EmptyState icon={ListOrderedIcon} title="No scores yet">
				The scoreboard fills in when the first answers are scored.
			</EmptyState>
		);
	const estimatedIds = estimatedContendersOf(experiment);
	const columns = groups.flatMap((group) => group.columns);
	const bestContenders = new Map(
		columns.map((scoreColumn) => [
			scoreColumn.id,
			bestContenderOf(scoreColumn, scorecards),
		]),
	);
	return (
		<PanelGrid label="Scoreboard">
			<Panel
				icon={ListOrderedIcon}
				title="Scoreboard"
				titleId="experiment-scorecards-title"
				aside={
					<span className="metric-explainer-aside">
						<span className="mc-sub">
							Point at or tap a column name to see how its score is counted.
							Violet is the best value. Point at a value for its{" "}
							<VerdictLoopLabel concept="confidence_interval">
								95% confidence interval
							</VerdictLoopLabel>
						</span>
						<Button
							type="button"
							variant="text"
							onClick={() => onExplain(FIRST_EXPLAINED_METRIC)}
						>
							<PlayIcon size={14} aria-hidden="true" />
							{METRIC_EXPLAINER_TITLE}
						</Button>
					</span>
				}
			>
				<Table containerClassName="table-scroll-capped">
					<caption className="sr-only">Scores per contender</caption>
					<TableHeader>
						<TableRow>
							<TableHead
								scope="col"
								rowSpan={2}
								className="sticky-col score-contender"
							>
								<span className="th-label">
									<SlidersIcon aria-hidden="true" />
									Contender
								</span>
							</TableHead>
							{groups.map((group) => (
								<TableHead
									key={group.id}
									scope="colgroup"
									colSpan={group.columns.length}
									icon={group.icon}
								>
									{group.label}
								</TableHead>
							))}
						</TableRow>
						<TableRow>
							{groups.map((group) => (
								<Fragment key={group.id}>
									{group.columns.map((scoreColumn) => (
										<ScoreColumnHead
											key={scoreColumn.id}
											scoreColumn={scoreColumn}
											onExplain={onExplain}
										/>
									))}
								</Fragment>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{scorecards.map((scorecard) => (
							<TableRow key={scorecard.contender_id}>
								<TableHead scope="row" className="sticky-col score-contender">
									<ContenderIdentityCell
										identity={identities.get(scorecard.contender_id)}
										fallbackName={
											names.get(scorecard.contender_id) ??
											contenderLabelOf(experiment, scorecard, directory)
										}
									/>
									{scorecard.fallback_runs > 0 && (
										<span
											className="mc-sub run-notes"
											title="Answers whose reranker failed and kept the retrieval order."
										>
											{formatInt(scorecard.fallback_runs)} rerank{" "}
											{scorecard.fallback_runs === 1 ? "fallback" : "fallbacks"}
										</span>
									)}
								</TableHead>
								{columns.map((scoreColumn) => (
									<TableCell key={scoreColumn.id}>
										<ScoreCell
											scoreColumn={scoreColumn}
											summary={summaryOf(scoreColumn, scorecard)}
											isBest={
												bestContenders.get(scoreColumn.id) ===
												scorecard.contender_id
											}
											isCostEstimated={estimatedIds.has(scorecard.contender_id)}
										/>
									</TableCell>
								))}
							</TableRow>
						))}
					</TableBody>
				</Table>
				<EstimatedCostNote isShown={estimatedIds.size > 0} />
			</Panel>
		</PanelGrid>
	);
}
