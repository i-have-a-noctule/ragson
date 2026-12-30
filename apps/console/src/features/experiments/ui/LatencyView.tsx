import { formatInt } from "@/shared/lib/format";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { EmptyState } from "@/shared/ui/EmptyState";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import { ClockIcon, HashIcon, SlidersIcon, TimerIcon } from "@/shared/ui/icons";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type {
	Contender,
	Experiment,
	RAGResult,
	StrategyScorecard,
} from "../model/experiment-types";
import { failedRunsOf } from "../model/failed-runs";
import {
	type LatencyStatisticsRow,
	latencyStatistics,
} from "../model/latency-statistics";
import {
	formatStageTime,
	meanStageLatency,
	scorecardStageLatency,
} from "../model/stage-latency";
import { LATENCY_LOOPS } from "./metric-loops";
import { StageLatencyChart } from "./StageLatencyChart";

const optionalTime = (milliseconds: number | null) =>
	milliseconds === null ? "n/a" : formatStageTime(milliseconds);

const resultsOf = (experiment: Experiment, contender: Contender) =>
	experiment.cases.flatMap((caseResult) =>
		caseResult.runs
			.filter(
				(run) =>
					run.contender_id === contender.contender_id && run.status === "done",
			)
			.flatMap((run): RAGResult[] => (run.result ? [run.result] : [])),
	);

function stagesOf(
	experiment: Experiment,
	contender: Contender,
	scorecard: StrategyScorecard | undefined,
) {
	const hasStageSummaries =
		scorecard && Object.keys(scorecard.stage_latency ?? {}).length > 0;
	return hasStageSummaries
		? scorecardStageLatency(scorecard)
		: meanStageLatency(resultsOf(experiment, contender));
}

function StatisticCells({ row }: { row: LatencyStatisticsRow }) {
	return (
		<>
			<TableCell className="mc-mono">{formatStageTime(row.mean)}</TableCell>
			<TableCell className="mc-mono">
				{optionalTime(row.percentile50)}
			</TableCell>
			<TableCell className="mc-mono">
				{optionalTime(row.percentile90)}
			</TableCell>
			<TableCell className="mc-mono">
				{optionalTime(row.percentile99)}
			</TableCell>
			<TableCell className="mc-mono">{formatInt(row.sampleCount)}</TableCell>
		</>
	);
}

function StatisticHeads({ firstLabel }: { firstLabel: string }) {
	return (
		<TableRow>
			<TableHead scope="col" icon={SlidersIcon}>
				{firstLabel}
			</TableHead>
			<TableHead scope="col" icon={ClockIcon}>
				<LoopLabel loop={LATENCY_LOOPS.mean}>Mean</LoopLabel>
			</TableHead>
			<TableHead scope="col" icon={TimerIcon}>
				<LoopLabel loop={LATENCY_LOOPS.p50}>p50</LoopLabel>
			</TableHead>
			<TableHead scope="col" icon={TimerIcon}>
				<LoopLabel loop={LATENCY_LOOPS.p90}>p90</LoopLabel>
			</TableHead>
			<TableHead scope="col" icon={TimerIcon}>
				<LoopLabel loop={LATENCY_LOOPS.p99}>p99</LoopLabel>
			</TableHead>
			<TableHead scope="col" icon={HashIcon}>
				Answers
			</TableHead>
		</TableRow>
	);
}

export function LatencyView({
	experiment,
	names,
}: {
	experiment: Experiment;
	names: ReadonlyMap<string, string>;
}) {
	const scorecardsById = new Map(
		(experiment.scorecards ?? []).map((scorecard) => [
			scorecard.contender_id,
			scorecard,
		]),
	);
	const contenderRows = experiment.contenders.map((contender) => {
		const scorecard = scorecardsById.get(contender.contender_id);
		return {
			contender,
			label: names.get(contender.contender_id) ?? "",
			stages: stagesOf(experiment, contender, scorecard),
			statistics: scorecard ? latencyStatistics(scorecard) : null,
		};
	});
	const hasLatency = contenderRows.some((row) => row.stages.length > 0);
	if (!hasLatency)
		return (
			<EmptyState icon={ClockIcon} title="No latency yet">
				The chart fills in when the first answers finish.
			</EmptyState>
		);
	const statisticRows = contenderRows.filter((row) => row.statistics?.total);
	const failedRuns = failedRunsOf(experiment.cases).length;
	return (
		<PanelGrid label="Latency">
			<Panel
				icon={ClockIcon}
				title="Latency by stage"
				titleId="experiment-latency-title"
				aside={
					<span className="mc-sub">
						Each bar adds the mean time of the stages.
					</span>
				}
			>
				<StageLatencyChart
					rows={contenderRows.map((row) => ({
						contenderId: row.contender.contender_id,
						label: row.label,
						stages: row.stages,
					}))}
				/>
			</Panel>
			{statisticRows.length > 0 && (
				<Panel
					icon={TimerIcon}
					title="Mean and tail latency"
					titleId="experiment-latency-percentiles-title"
					aside={
						<span className="mc-sub">
							p90: nine answers in ten finish within this time.
						</span>
					}
				>
					<Table>
						<caption className="sr-only">
							Mean and percentile latency per contender
						</caption>
						<TableHeader>
							<StatisticHeads firstLabel="Contender" />
						</TableHeader>
						<TableBody>
							{statisticRows.map(
								(row) =>
									row.statistics?.total && (
										<TableRow key={row.contender.contender_id}>
											<TableHead scope="row">{row.label}</TableHead>
											<StatisticCells row={row.statistics.total} />
										</TableRow>
									),
							)}
						</TableBody>
					</Table>
					{failedRuns > 0 && (
						<p className="hint">
							{failedRuns === 1
								? "1 failed run has no latency, so it is left out of these numbers."
								: `${failedRuns} failed runs have no latency, so they are left out of these numbers.`}
						</p>
					)}
					{statisticRows.map(
						(row) =>
							row.statistics &&
							row.statistics.components.length > 0 && (
								<Collapsible key={row.contender.contender_id}>
									<CollapsibleTrigger>
										Components of {row.label}
									</CollapsibleTrigger>
									<CollapsibleContent>
										<Table>
											<caption className="sr-only">
												Latency per component of {row.label}
											</caption>
											<TableHeader>
												<StatisticHeads firstLabel="Component" />
											</TableHeader>
											<TableBody>
												{row.statistics.components.map((component) => (
													<TableRow key={component.component}>
														<TableHead scope="row" className="mc-mono">
															{component.component}
														</TableHead>
														<StatisticCells row={component} />
													</TableRow>
												))}
											</TableBody>
										</Table>
									</CollapsibleContent>
								</Collapsible>
							),
					)}
				</Panel>
			)}
		</PanelGrid>
	);
}
