import { Trophy } from "lucide-react";
import { useStrategyDirectory } from "@/features/strategies";
import { formatPercent, formatSeconds } from "@/shared/lib/format";
import { Meter } from "@/shared/ui/Panel";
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
	EvaluationCaseResult,
	StrategyScorecard,
} from "../model/experiment-types";
import {
	contenderLabel,
	duel,
	type ScoringRule,
	type Standing,
	type TieBreak,
} from "../model/tournament";

const PERCENT = 100;
const TINT_BASE_PERCENT = 10;
const TINT_RANGE_PERCENT = 60;

/** The cell tint: violet when the row wins most cases, coral when it loses most, stronger further from even. */
const cellTint = (winRate: number) => {
	const strength = Math.round(
		TINT_BASE_PERCENT + Math.abs(winRate - 0.5) * 2 * TINT_RANGE_PERCENT,
	);
	const color = winRate >= 0.5 ? "var(--accent-brand)" : "var(--status-error)";
	return `color-mix(in srgb, ${color} ${strength}%, transparent)`;
};

export function WinRateMatrix({
	contenders,
	cases,
	tieBreak,
	rule,
	onOpenDuel,
}: {
	contenders: readonly Contender[];
	cases: readonly EvaluationCaseResult[];
	tieBreak: TieBreak;
	rule: ScoringRule;
	onOpenDuel: (firstId: string, secondId: string) => void;
}) {
	const directory = useStrategyDirectory();
	return (
		<Table variant="matrix" containerClassName="win-rate-matrix">
			<caption className="sr-only">
				Share of cases the row contender wins against the column contender
			</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col">Row beats column</TableHead>
					{contenders.map((contender, position) => (
						<TableHead
							key={contender.contender_id}
							scope="col"
							title={contenderLabel(contender, directory)}
						>
							<span className="mc-mono">{position + 1}</span>
						</TableHead>
					))}
				</TableRow>
			</TableHeader>
			<TableBody>
				{contenders.map((row, rowPosition) => (
					<TableRow key={row.contender_id}>
						<TableHead scope="row" className="win-rate-row-label">
							<span className="mc-mono">{rowPosition + 1}</span>
							<span className="win-rate-row-name">
								{contenderLabel(row, directory)}
							</span>
						</TableHead>
						{contenders.map((column, columnPosition) => {
							if (row.contender_id === column.contender_id)
								return (
									<TableCell key={column.contender_id}>
										<span className="win-rate-diagonal" aria-hidden="true" />
									</TableCell>
								);
							const result = duel(
								cases,
								row.contender_id,
								column.contender_id,
								tieBreak,
								rule,
							);
							const notJudgedNote = result.notJudged.length
								? ` ${result.notJudged.length} not judged.`
								: "";
							return (
								<TableCell key={column.contender_id}>
									{result.winRate === null ? (
										<span className="win-rate-empty">No shared cases</span>
									) : (
										<button
											type="button"
											className="win-rate-cell"
											style={{ "--cell-tint": cellTint(result.winRate) }}
											title={notJudgedNote.trim() || undefined}
											aria-label={`${rowPosition + 1} against ${columnPosition + 1}: wins ${formatPercent(result.winRate)} of ${result.shared} cases.${notJudgedNote} Open the cases.`}
											onClick={() =>
												onOpenDuel(row.contender_id, column.contender_id)
											}
										>
											{Math.round(result.winRate * PERCENT)}%
										</button>
									)}
								</TableCell>
							);
						})}
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}

export function StandingsList({
	standings,
	scorecards,
}: {
	standings: readonly Standing[];
	scorecards: readonly StrategyScorecard[];
}) {
	const directory = useStrategyDirectory();
	return (
		<ol className="standings">
			{standings.map((standing, rank) => {
				const scorecard = scorecards.find(
					(candidate) =>
						candidate.contender_id === standing.contender.contender_id,
				);
				const correctness = scorecard?.metrics.correctness_probability?.mean;
				const latency = scorecard?.metrics.latency_ms?.mean;
				const isChampion = rank === 0 && standing.played > 0;
				const facts = [
					correctness === undefined
						? null
						: `${formatPercent(correctness)} correct`,
					latency === undefined ? null : `${formatSeconds(latency)} mean`,
				].filter(Boolean);
				return (
					<li
						key={standing.contender.contender_id}
						className="standing"
						data-champion={isChampion || undefined}
					>
						<span className="standing-rank">
							{isChampion ? (
								<Trophy size={14} aria-label="Champion" />
							) : (
								rank + 1
							)}
						</span>
						<span className="standing-name">
							<span>
								<span className="mc-mono">{standing.number}</span>{" "}
								{contenderLabel(standing.contender, directory)}
							</span>
							{facts.length > 0 && (
								<span className="mc-sub">{facts.join(" · ")}</span>
							)}
						</span>
						<span className="standing-record mc-mono">
							{standing.played
								? `${standing.beaten} W · ${standing.lost} L`
								: "No cases yet"}
						</span>
						{standing.averageWinRate !== null && (
							<Meter
								fraction={standing.averageWinRate}
								label={`Average win rate ${formatPercent(standing.averageWinRate)}`}
								isBest={isChampion}
							/>
						)}
					</li>
				);
			})}
		</ol>
	);
}
