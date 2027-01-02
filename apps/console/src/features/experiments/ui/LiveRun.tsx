import { useNow } from "@/shared/hooks/useNow";
import { formatCost, formatInt, formatPercent } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
	ActivityIcon,
	AlertIcon,
	ArrowRightIcon,
	CheckIcon,
	ClockIcon,
	CoinsIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { estimatedContendersOf } from "../model/estimated-cost";
import type { Experiment, ScoringRule } from "../model/experiment-types";
import { failedRunsOf } from "../model/failed-runs";
import {
	costSoFar,
	durationText,
	progressTitle,
	standingText,
	timeLeftMs,
	wallRowsOf,
} from "../model/run-wall";
import { RunWall } from "./RunWall";

/** The figure strip while an experiment runs: how far, how long, how much, what failed. */
export function LiveRunTiles({
	experiment,
	rule,
}: {
	experiment: Experiment;
	rule: ScoringRule;
}) {
	const now = useNow(true);
	const total = experiment.cases.length * experiment.contenders.length;
	const finished = wallRowsOf(experiment, rule).reduce(
		(sum, row) => sum + row.finished,
		0,
	);
	const failedCount = failedRunsOf(experiment.cases).length;
	const elapsedMs = experiment.started_at
		? now - Date.parse(experiment.started_at)
		: 0;
	const leftMs = timeLeftMs(elapsedMs, finished, total);
	const cost = costSoFar(experiment.cases);
	const isCostEstimated = estimatedContendersOf(experiment).size > 0;
	return (
		<StatTiles label="Progress in numbers">
			<StatTile
				icon={ActivityIcon}
				label="Runs finished"
				value={`${formatInt(finished)} / ${formatInt(total)}`}
				note={`${formatPercent(total === 0 ? 0 : finished / total)} done`}
			/>
			<StatTile
				icon={ClockIcon}
				label="Time left"
				value={leftMs === null ? "..." : `about ${durationText(leftMs)}`}
				note={leftMs === null ? "Known after a few answers" : "At this speed"}
			/>
			{cost !== null && (
				<StatTile
					icon={CoinsIcon}
					label="Cost so far"
					value={formatCost(cost, isCostEstimated)}
					note={
						isCostEstimated
							? "Paid calls, plus your subscription at API price"
							: "Answers and judge"
					}
				/>
			)}
			<StatTile
				icon={AlertIcon}
				label="Failed runs"
				value={formatInt(failedCount)}
				tone={failedCount > 0 ? "alert" : undefined}
				note={failedCount > 0 ? "Counted as wrong answers" : "All good"}
			/>
		</StatTiles>
	);
}

interface LiveRunViewProps {
	experiment: Experiment;
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
	isFinished: boolean;
	onCompare: (caseId: string) => void;
	onOpenResult: () => void;
}

/** The Overview of an experiment that runs: what happens now, then the wall of its answers. */
export function LiveRunView({
	experiment,
	rule,
	names,
	isFinished,
	onCompare,
	onOpenResult,
}: LiveRunViewProps) {
	const rows = wallRowsOf(experiment, rule);
	const nameOf = (contenderId: string) => names.get(contenderId) ?? contenderId;
	const [failure] = failedRunsOf(experiment.cases);
	return (
		<div className="live-run">
			<div className="live-run-banner">
				{isFinished ? (
					<CheckIcon size={24} aria-hidden="true" />
				) : (
					<Loader size="inline" motion="merge" label="The experiment runs" />
				)}
				<div className="live-run-text">
					<h2>{isFinished ? "Every answer is scored" : progressTitle(rows)}</h2>
					<p>
						{isFinished
							? "The wall is now in order, with the hardest questions first."
							: standingText(rows, nameOf)}
					</p>
				</div>
				{isFinished && (
					<Button type="button" variant="primary" onClick={onOpenResult}>
						Open the result
						<ArrowRightIcon size={16} aria-hidden="true" />
					</Button>
				)}
				<p className="sr-only" role="status">
					{isFinished ? "Every answer is scored" : ""}
				</p>
			</div>
			{failure && (
				<p className="live-run-failure" role="alert">
					<AlertIcon size={14} aria-hidden="true" />
					<span>
						<strong>
							{`${nameOf(failure.contenderId)} failed on "${failure.question}"`}
						</strong>{" "}
						{failure.error} {!isFinished && "The other runs go on."}
					</span>
				</p>
			)}
			<RunWall
				experiment={experiment}
				rows={rows}
				rule={rule}
				names={names}
				isSorted={isFinished}
				onCompare={onCompare}
			/>
			{!isFinished && (
				<p className="hint">
					You can leave this page. The run goes on, and the sidebar shows it.
				</p>
			)}
		</div>
	);
}
