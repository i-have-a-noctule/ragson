import { strategyInfo } from "@/features/strategies";
import { Alert } from "@/shared/ui/Alert";
import { runStatusMarker } from "@/shared/ui/StatusPill";
import type {
	RunStatus,
	RunView,
	StrategyRun,
} from "../model/playground-types";
import {
	comparesIndexes,
	playgroundRuns,
	runKeyOf,
	runTitle,
} from "../model/strategy-runs";

const STATUS_LABELS: Record<RunStatus, string> = {
	pending: "queued",
	running: "running",
	done: "done",
	failed: "failed",
};

interface ProgressItemProps {
	view: RunView;
	run: StrategyRun;
	onInspect: (runKey: string) => void;
}

function ProgressItem({ view, run, onInspect }: ProgressItemProps) {
	const label = `${runTitle(view, run.strategy, run.index_id)}, ${STATUS_LABELS[run.status]}`;
	const content = (
		<>
			{runStatusMarker(run.status)}
			<span>{strategyInfo(run.strategy).shortLabel}</span>
			{comparesIndexes(view) && (
				<span className="progress-index">{run.index_id}</span>
			)}
		</>
	);
	return (
		<li className="progress-item" data-status={run.status}>
			{run.status === "pending" ? (
				<span className="progress-chip">
					<span className="sr-only">{label}</span>
					<span aria-hidden="true" className="contents">
						{content}
					</span>
				</span>
			) : (
				<button
					type="button"
					className="progress-chip"
					aria-label={`${label}, open pipeline`}
					onClick={() => onInspect(runKeyOf(run))}
				>
					{content}
				</button>
			)}
		</li>
	);
}

export function RunHeader({
	view,
	onInspect,
}: {
	view: RunView;
	onInspect: (runKey: string) => void;
}) {
	return (
		<header className="run-head">
			<p className="eyebrow">Comparing answers to</p>
			<h2 className="run-question">{view.query}</h2>
			<p className="pipeline">{view.settingsLine}</p>
			<ol className="progress" aria-label="Runs in this comparison">
				{playgroundRuns(view).map((run) => (
					<ProgressItem
						key={runKeyOf(run)}
						view={view}
						run={run}
						onInspect={onInspect}
					/>
				))}
			</ol>
			{view.fatalError && <Alert>{view.fatalError}</Alert>}
		</header>
	);
}
