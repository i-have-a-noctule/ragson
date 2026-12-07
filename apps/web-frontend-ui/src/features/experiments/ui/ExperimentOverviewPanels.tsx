import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	ArrowRight,
	CircleAlert,
	RefreshCw,
	SlidersHorizontal,
	Target,
} from "lucide-react";
import { useStrategyDirectory } from "@/features/strategies";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt, formatScore } from "@/shared/lib/format";
import { PERCENT_MAX } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Meter, Panel, type PanelSpan } from "@/shared/ui/Panel";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	experimentQueryOptions,
	useExperiments,
} from "../api/experiment-queries";
import {
	activeExperiments,
	firstRunError,
	latestCompleted,
	latestFailed,
	OVERVIEW_METRICS,
	overviewScorecardRows,
} from "../model/experiment-overview";
import { experimentStats } from "../model/experiment-stats";
import {
	EXPERIMENT_STATUS_PILLS,
	experimentProgress,
} from "../model/experiment-status";
import type { Experiment, ExperimentSummary } from "../model/experiment-types";
import { contenderLabelOf } from "../model/tournament";

function OpenExperimentLink({
	experimentId,
	label,
}: {
	experimentId: string;
	label: string;
}) {
	return (
		<Button asChild variant="text">
			<Link to="/experiments/$experimentId" params={{ experimentId }}>
				{label}
				<ArrowRight size={14} aria-hidden="true" />
			</Link>
		</Button>
	);
}

function useExperimentDetail(experimentId: string) {
	return useQuery(experimentQueryOptions(experimentId));
}

function DetailState({
	query,
}: {
	query: ReturnType<typeof useExperimentDetail>;
}) {
	if (query.isPending) return <span className="skeleton skeleton-node" />;
	return (
		<Alert>
			<span>{messageOf(query.error, "Could not load this experiment.")}</span>
			{isRetryable(query.error) && (
				<Button
					type="button"
					variant="quiet"
					onClick={() => void query.refetch()}
				>
					Try again
				</Button>
			)}
		</Alert>
	);
}

function ScorecardPanel({
	summary,
	span,
}: {
	summary: ExperimentSummary;
	span: PanelSpan;
}) {
	const directory = useStrategyDirectory();
	const query = useExperimentDetail(summary.experiment_id);
	const statusPill = EXPERIMENT_STATUS_PILLS[summary.status];
	const rows = query.data
		? overviewScorecardRows(query.data.scorecards ?? [])
		: [];
	return (
		<Panel
			icon={Target}
			title={`Latest completed: ${summary.name}`}
			titleId="experiment-overview-scorecard"
			span={span}
			aside={
				<span className="experiment-panel-aside">
					<StatusPill status={statusPill.status} label={statusPill.label} />
					<OpenExperimentLink
						experimentId={summary.experiment_id}
						label="Open"
					/>
				</span>
			}
		>
			{query.data && (
				<p className="mc-sub">
					Knowledge base: {query.data.knowledge_base_id} · Dataset:{" "}
					{query.data.dataset_name} · {formatInt(query.data.cases.length)}{" "}
					{query.data.cases.length === 1 ? "question" : "questions"}
				</p>
			)}
			{!query.data ? (
				<DetailState query={query} />
			) : rows.length === 0 ? (
				<p className="hint">No scorecards were saved for this experiment.</p>
			) : (
				<Table className="experiment-overview-table">
					<caption className="sr-only">
						Scores per contender of the latest completed experiment
					</caption>
					<TableHeader>
						<TableRow>
							<TableHead scope="col" icon={SlidersHorizontal}>
								Contender
							</TableHead>
							{OVERVIEW_METRICS.map(({ key, label }) => (
								<TableHead key={key} scope="col">
									{label}
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map(({ scorecard, metrics }) => (
							<TableRow key={scorecard.contender_id}>
								<TableHead scope="row">
									{contenderLabelOf(query.data, scorecard, directory)}
								</TableHead>
								{OVERVIEW_METRICS.map(({ key, label }) => {
									const cell = metrics[key];
									return (
										<TableCell key={key}>
											{cell ? (
												<span
													className="experiment-meter-cell"
													data-best={cell.isBest || undefined}
												>
													<Meter
														fraction={cell.mean}
														label={label}
														isBest={cell.isBest}
													/>
													{formatScore(cell.mean)}
												</span>
											) : (
												<span className="muted">n/a</span>
											)}
										</TableCell>
									);
								})}
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}
		</Panel>
	);
}

function RunningNowPanel({
	summary,
	othersCount,
}: {
	summary: ExperimentSummary;
	othersCount: number;
}) {
	const query = useExperimentDetail(summary.experiment_id);
	const statusPill = EXPERIMENT_STATUS_PILLS[summary.status];
	return (
		<Panel
			icon={RefreshCw}
			title="Running now"
			titleId="experiment-overview-running"
			span={4}
			aside={<StatusPill status={statusPill.status} label={statusPill.label} />}
		>
			<div>
				<strong className="experiment-panel-name">{summary.name}</strong>
				<p className="mc-sub">
					{summary.dataset_name ?? summary.dataset_id} ·{" "}
					{formatInt(summary.strategies.length)} architectures
				</p>
			</div>
			{query.data ? (
				<RunningProgress experiment={query.data} />
			) : (
				<DetailState query={query} />
			)}
			{othersCount > 0 && (
				<p className="mc-sub">
					{formatInt(othersCount)} more running or queued
				</p>
			)}
			<OpenExperimentLink
				experimentId={summary.experiment_id}
				label="Open live view"
			/>
		</Panel>
	);
}

function RunningProgress({ experiment }: { experiment: Experiment }) {
	const progress = experimentProgress(experiment);
	const percent =
		progress.totalRuns === 0
			? null
			: (progress.finishedRuns / progress.totalRuns) * PERCENT_MAX;
	return (
		<>
			<ProgressBar
				percent={percent}
				label="Runs finished"
				caption={`${formatInt(progress.finishedRuns)} / ${formatInt(progress.totalRuns)} runs finished`}
			/>
			<dl className="kv">
				<dt>Started</dt>
				<dd>
					{experiment.started_at
						? formatDateTime(experiment.started_at)
						: "Not yet"}
				</dd>
				<dt>Failed runs so far</dt>
				<dd>{formatInt(progress.failedRuns)}</dd>
			</dl>
		</>
	);
}

function AttentionPanel({
	summary,
	failedCount,
}: {
	summary: ExperimentSummary;
	failedCount: number;
}) {
	const query = useExperimentDetail(summary.experiment_id);
	const error = query.data ? firstRunError(query.data) : null;
	return (
		<Panel
			icon={CircleAlert}
			title="Attention"
			titleId="experiment-overview-attention"
			tone="alert"
			aside={
				<OpenExperimentLink
					experimentId={summary.experiment_id}
					label="Open experiment"
				/>
			}
		>
			<div>
				<strong className="experiment-panel-name">{summary.name} failed</strong>
				<p className="mc-sub">
					{formatDateTime(summary.created_at)}
					{failedCount > 1 &&
						` · ${formatInt(failedCount)} failed experiments in total`}
				</p>
			</div>
			{query.data ? (
				<p className="experiment-panel-error">
					{error ?? "No run recorded an error. Check the backend logs."}
				</p>
			) : (
				<DetailState query={query} />
			)}
		</Panel>
	);
}

/** The latest completed scorecard, the experiment running now and the latest failure. */
export function ExperimentOverviewPanels() {
	const experiments = useExperiments();
	if (!experiments.data) return null;
	const completed = latestCompleted(experiments.data);
	const failed = latestFailed(experiments.data);
	const active = activeExperiments(experiments.data);
	const [running] = active;
	const failedCount = experimentStats(experiments.data).failed;
	return (
		<>
			{completed && (
				<ScorecardPanel summary={completed} span={running ? 8 : 12} />
			)}
			{running && (
				<RunningNowPanel summary={running} othersCount={active.length - 1} />
			)}
			{failed && <AttentionPanel summary={failed} failedCount={failedCount} />}
		</>
	);
}
