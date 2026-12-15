import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { PERCENT_MAX } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/IconButton";
import {
	AlertIcon,
	ArrowRightIcon,
	RefreshIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Panel } from "@/shared/ui/Panel";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	experimentQueryOptions,
	experimentReportQueryOptions,
	useExperiments,
} from "../api/experiment-queries";
import { isDismissedFailure } from "../model/dismissed-failure";
import {
	activeExperiments,
	firstRunError,
	latestFailed,
} from "../model/experiment-overview";
import { experimentStats } from "../model/experiment-stats";
import { EXPERIMENT_STATUS_PILLS } from "../model/experiment-status";
import type {
	ExperimentReport,
	ExperimentSummary,
} from "../model/experiment-types";
import { DEFAULT_TIE_BREAK } from "../model/tie-break";
import { useDismissedFailure } from "./useDismissedFailure";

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
				<ArrowRightIcon size={14} aria-hidden="true" />
			</Link>
		</Button>
	);
}

function useExperimentDetail(experimentId: string) {
	return useQuery(experimentQueryOptions(experimentId));
}

function DetailState({ query }: { query: UseQueryResult<unknown> }) {
	if (query.isPending)
		return <Loader motion="merge" label="Loading the experiment" />;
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

function RunningNowPanel({
	summary,
	othersCount,
}: {
	summary: ExperimentSummary;
	othersCount: number;
}) {
	const query = useQuery(
		experimentReportQueryOptions(summary.experiment_id, DEFAULT_TIE_BREAK),
	);
	const statusPill = EXPERIMENT_STATUS_PILLS[summary.status];
	return (
		<Panel
			icon={RefreshIcon}
			title="Running now"
			titleId="experiment-overview-running"
			aside={<StatusPill status={statusPill.status} label={statusPill.label} />}
		>
			<div>
				<strong className="experiment-panel-name">{summary.name}</strong>
				<p className="mc-sub">
					{summary.testset_name ?? summary.testset_id} ·{" "}
					{formatInt(summary.strategies.length)} architectures
				</p>
			</div>
			{query.data ? (
				<RunningProgress report={query.data} />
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

function RunningProgress({ report }: { report: ExperimentReport }) {
	const {
		finished_runs: finishedRuns,
		total_runs: totalRuns,
		failed_runs: failedRuns,
	} = report.progress;
	const percent =
		totalRuns === 0 ? null : (finishedRuns / totalRuns) * PERCENT_MAX;
	return (
		<>
			<ProgressBar
				motion="merge"
				percent={percent}
				label="Runs finished"
				caption={`${formatInt(finishedRuns)} / ${formatInt(totalRuns)} runs finished`}
			/>
			<dl className="kv">
				<dt>Started</dt>
				<dd>
					{report.started_at ? formatDateTime(report.started_at) : "Not yet"}
				</dd>
				<dt>Failed runs so far</dt>
				<dd>{formatInt(failedRuns)}</dd>
			</dl>
		</>
	);
}

function AttentionPanel({
	summary,
	failedCount,
	onDismiss,
}: {
	summary: ExperimentSummary;
	failedCount: number;
	onDismiss: () => void;
}) {
	const query = useExperimentDetail(summary.experiment_id);
	const error = query.data ? firstRunError(query.data) : null;
	return (
		<Panel
			icon={AlertIcon}
			title="Attention"
			titleId="experiment-overview-attention"
			tone="alert"
			aside={
				<span className="mc-panel-actions">
					<OpenExperimentLink
						experimentId={summary.experiment_id}
						label="Open experiment"
					/>
					<IconButton
						icon={XIcon}
						label="Close this alert"
						onClick={onDismiss}
					/>
				</span>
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
					{error ??
						"No run recorded an error, so the experiment stopped before its first case. Open it for its details."}
				</p>
			) : (
				<DetailState query={query} />
			)}
		</Panel>
	);
}

/** The experiment running now and the latest failure. */
export function ExperimentOverviewPanels() {
	const experiments = useExperiments();
	const { dismissedExperimentId, dismiss } = useDismissedFailure();
	if (!experiments.data) return null;
	const failed = latestFailed(experiments.data);
	const shownFailure =
		failed && !isDismissedFailure(dismissedExperimentId, failed.experiment_id)
			? failed
			: undefined;
	const active = activeExperiments(experiments.data);
	const [running] = active;
	const failedCount = experimentStats(experiments.data).failed;
	return (
		<>
			{running && (
				<RunningNowPanel summary={running} othersCount={active.length - 1} />
			)}
			{shownFailure && (
				<AttentionPanel
					summary={shownFailure}
					failedCount={failedCount}
					onDismiss={() => dismiss(shownFailure.experiment_id)}
				/>
			)}
		</>
	);
}
