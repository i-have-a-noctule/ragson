import { Clock, Hash, SlidersHorizontal, Timer } from "lucide-react";
import { useStrategyDirectory } from "@/features/strategies";
import { formatInt } from "@/shared/lib/format";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { EmptyState } from "@/shared/ui/EmptyState";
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
import {
	type LatencyStatisticsRow,
	latencyStatistics,
} from "../model/latency-statistics";
import {
	formatStageTime,
	meanStageLatency,
	scorecardStageLatency,
} from "../model/stage-latency";
import { contenderLabel } from "../model/tournament";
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
			<TableHead scope="col" icon={SlidersHorizontal}>
				{firstLabel}
			</TableHead>
			<TableHead scope="col" icon={Clock}>
				Mean
			</TableHead>
			<TableHead scope="col" icon={Timer}>
				p50
			</TableHead>
			<TableHead scope="col" icon={Timer}>
				p90
			</TableHead>
			<TableHead scope="col" icon={Timer}>
				p99
			</TableHead>
			<TableHead scope="col" icon={Hash}>
				Answers
			</TableHead>
		</TableRow>
	);
}

/** How fast each contender answers: the stage chart, then the mean and tail per component. */
export function LatencyView({
	experiment,
	numbers,
}: {
	experiment: Experiment;
	numbers: ReadonlyMap<string, number>;
}) {
	const directory = useStrategyDirectory();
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
			number: numbers.get(contender.contender_id) ?? 0,
			label: contenderLabel(contender, directory),
			stages: stagesOf(experiment, contender, scorecard),
			statistics: scorecard ? latencyStatistics(scorecard) : null,
		};
	});
	const hasLatency = contenderRows.some((row) => row.stages.length > 0);
	if (!hasLatency)
		return (
			<EmptyState icon={Clock} title="No latency yet">
				The chart fills in when the first answers finish.
			</EmptyState>
		);
	const statisticRows = contenderRows.filter((row) => row.statistics?.total);
	return (
		<PanelGrid label="Latency">
			<Panel
				icon={Clock}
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
						number: row.number,
						label: row.label,
						stages: row.stages,
					}))}
				/>
			</Panel>
			{statisticRows.length > 0 && (
				<Panel
					icon={Timer}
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
											<TableHead scope="row">
												<span className="mc-mono">{row.number}</span>{" "}
												{row.label}
											</TableHead>
											<StatisticCells row={row.statistics.total} />
										</TableRow>
									),
							)}
						</TableBody>
					</Table>
					{statisticRows.map(
						(row) =>
							row.statistics &&
							row.statistics.components.length > 0 && (
								<Collapsible key={row.contender.contender_id}>
									<CollapsibleTrigger>
										Components of {row.number}. {row.label}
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
