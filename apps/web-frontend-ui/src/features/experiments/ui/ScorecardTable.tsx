import {
	FileText,
	GitCompareArrows,
	ListChecks,
	MessageSquare,
	SlidersHorizontal,
	Target,
	Timer,
} from "lucide-react";
import { useStrategyDirectory } from "@/features/strategies";
import { formatInt, formatPercent, formatSeconds } from "@/shared/lib/format";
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
	MetricSummary,
	StrategyScorecard,
} from "../model/experiment-types";
import { contenderLabelOf } from "../model/tournament";

interface ScorecardTableProps {
	scorecards: StrategyScorecard[];
	contenders: Contender[];
	baselineContenderId: string;
}

function MetricText({
	metric,
	format,
}: {
	metric: MetricSummary | undefined;
	format: (fraction: number) => string;
}) {
	if (!metric) return <span className="muted">n/a</span>;
	const interval = `${format(metric.confidence_interval_low)} to ${format(metric.confidence_interval_high)}`;
	return (
		<span
			className="metric-value"
			title={`95% confidence interval: ${interval}`}
		>
			{format(metric.mean)}
		</span>
	);
}

function DifferenceText({
	scorecard,
	baseline,
}: {
	scorecard: StrategyScorecard;
	baseline: string;
}) {
	if (scorecard.contender_id === baseline)
		return <span className="muted">baseline</span>;
	const difference =
		scorecard.difference_from_baseline?.correctness_probability;
	if (!difference) return <span className="muted">n/a</span>;
	const sign = difference.mean > 0 ? "+" : "";
	return (
		<span className="metric-value">
			{sign}
			{formatPercent(difference.mean)}
		</span>
	);
}

export function ScorecardTable({
	scorecards,
	contenders,
	baselineContenderId,
}: ScorecardTableProps) {
	const directory = useStrategyDirectory();
	const showsDifference = scorecards.length > 1;
	const baseline = scorecards.find(
		(scorecard) => scorecard.contender_id === baselineContenderId,
	);
	return (
		<Table>
			<caption className="sr-only">Scorecard per contender</caption>
			<TableHeader>
				<TableRow>
					<TableHead
						scope="col"
						className="sticky-col"
						icon={SlidersHorizontal}
					>
						Contender
					</TableHead>
					<TableHead scope="col" icon={MessageSquare}>
						Answers
					</TableHead>
					<TableHead scope="col" icon={ListChecks}>
						Passed checks
					</TableHead>
					<TableHead scope="col" icon={Target}>
						Correct
					</TableHead>
					<TableHead scope="col" icon={FileText}>
						Source recall
					</TableHead>
					<TableHead scope="col" icon={Timer}>
						Latency
					</TableHead>
					{showsDifference && (
						<TableHead scope="col" icon={GitCompareArrows}>
							Correct vs{" "}
							{baseline
								? contenderLabelOf({ contenders }, baseline, directory)
								: "baseline"}
						</TableHead>
					)}
				</TableRow>
			</TableHeader>
			<TableBody>
				{scorecards.map((scorecard) => (
					<TableRow key={scorecard.contender_id}>
						<TableHead scope="row" className="sticky-col">
							{contenderLabelOf({ contenders }, scorecard, directory)}
						</TableHead>
						<TableCell>
							{formatInt(scorecard.metrics.gate_pass_rate?.sample_count ?? 0)}
						</TableCell>
						<TableCell>
							<MetricText
								metric={scorecard.metrics.gate_pass_rate}
								format={formatPercent}
							/>
						</TableCell>
						<TableCell>
							<MetricText
								metric={scorecard.metrics.correctness_probability}
								format={formatPercent}
							/>
						</TableCell>
						<TableCell>
							<MetricText
								metric={scorecard.metrics.source_recall}
								format={formatPercent}
							/>
						</TableCell>
						<TableCell>
							<MetricText
								metric={scorecard.metrics.latency_ms}
								format={formatSeconds}
							/>
						</TableCell>
						{showsDifference && (
							<TableCell>
								<DifferenceText
									scorecard={scorecard}
									baseline={baselineContenderId}
								/>
							</TableCell>
						)}
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}
