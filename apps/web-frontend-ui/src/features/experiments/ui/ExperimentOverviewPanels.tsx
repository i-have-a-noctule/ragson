import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CircleAlert, RefreshCw } from "lucide-react";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { PERCENT_MAX } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Loader } from "@/shared/ui/Loader";
import { Panel } from "@/shared/ui/Panel";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	experimentQueryOptions,
	useExperiments,
} from "../api/experiment-queries";
import {
	activeExperiments,
	firstRunError,
	latestFailed,
} from "../model/experiment-overview";
import { experimentStats } from "../model/experiment-stats";
import {
	EXPERIMENT_STATUS_PILLS,
	experimentProgress,
} from "../model/experiment-status";
import type { Experiment, ExperimentSummary } from "../model/experiment-types";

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
	const query = useExperimentDetail(summary.experiment_id);
	const statusPill = EXPERIMENT_STATUS_PILLS[summary.status];
	return (
		<Panel
			icon={RefreshCw}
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
				motion="merge"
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

/** The experiment running now and the latest failure. */
export function ExperimentOverviewPanels() {
	const experiments = useExperiments();
	if (!experiments.data) return null;
	const failed = latestFailed(experiments.data);
	const active = activeExperiments(experiments.data);
	const [running] = active;
	const failedCount = experimentStats(experiments.data).failed;
	return (
		<>
			{running && (
				<RunningNowPanel summary={running} othersCount={active.length - 1} />
			)}
			{failed && <AttentionPanel summary={failed} failedCount={failedCount} />}
		</>
	);
}
