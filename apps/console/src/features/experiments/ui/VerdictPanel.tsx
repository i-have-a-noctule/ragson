import { formatSeconds } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
	CheckCheckIcon,
	ClockIcon,
	CoinsIcon,
	FlagIcon,
	GaugeIcon,
	type IconComponent,
	PlayIcon,
	ScaleIcon,
	TrophyIcon,
	UsersIcon,
	ZapIcon,
} from "@/shared/ui/icons";
import { Meter, Panel } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type {
	ContenderOutcome,
	ScoringRule,
	Verdict,
} from "../model/experiment-types";
import {
	formatCostPer100,
	formatPoints,
	formatQuality,
	outcomeNotes,
	outcomeOf,
	verdictText,
} from "../model/verdict";

function DistinctionTag({
	icon: Icon,
	label,
	isBrand = true,
}: {
	icon: IconComponent;
	label: string;
	isBrand?: boolean;
}) {
	return (
		<span className={isBrand ? "tag tag-changed" : "tag"}>
			<Icon size={12} aria-hidden="true" />
			{label}
		</span>
	);
}

function Distinctions({
	outcome,
	verdict,
}: {
	outcome: ContenderOutcome;
	verdict: Verdict;
}) {
	const contenderId = outcome.contender_id;
	return (
		<span className="verdict-tags">
			{contenderId === verdict.best_contender_id && (
				<DistinctionTag icon={GaugeIcon} label="Best quality" />
			)}
			{contenderId === verdict.fastest_contender_id && (
				<DistinctionTag icon={ZapIcon} label="Fastest" />
			)}
			{contenderId === verdict.cheapest_contender_id && (
				<DistinctionTag icon={CoinsIcon} label="Cheapest" />
			)}
			{contenderId === verdict.balanced_contender_id && (
				<DistinctionTag icon={ScaleIcon} label="Best balance" />
			)}
			{contenderId === verdict.baseline_contender_id && (
				<DistinctionTag icon={FlagIcon} label="Baseline" isBrand={false} />
			)}
		</span>
	);
}

const PERCENT = 100;

/** The answer first: who answers best and by how much, then every contender ranked by quality. */
export const WINNER_EXPLAINER_LABEL = "How we pick a winner";

export function VerdictPanel({
	verdict,
	names,
	rule,
	onExplainWinner,
}: {
	verdict: Verdict;
	names: ReadonlyMap<string, string>;
	rule: ScoringRule;
	onExplainWinner: () => void;
}) {
	const labelOf = (outcome: ContenderOutcome) =>
		names.get(outcome.contender_id) ?? outcome.contender_id;
	const text = verdictText(verdict, labelOf, rule);
	const qualityLabel = rule === "judge" ? "Correct" : "Passed";
	const showsCost = verdict.rows.some((outcome) => outcome.cost_usd !== null);
	const baseline = outcomeOf(verdict, verdict.baseline_contender_id);
	const weights = verdict.balance_weights;
	return (
		<Panel
			icon={TrophyIcon}
			title="Verdict"
			titleId="experiment-verdict-title"
			aside={
				<Button type="button" variant="text" onClick={onExplainWinner}>
					<PlayIcon size={14} aria-hidden="true" />
					{WINNER_EXPLAINER_LABEL}
				</Button>
			}
		>
			{text ? (
				<div className="verdict-text">
					<p className="verdict-headline">{text.headline}</p>
					{text.details.length > 0 && (
						<p className="verdict-details">{text.details.join(" ")}</p>
					)}
				</div>
			) : (
				<p className="hint">
					The verdict appears when the first answers are scored.
				</p>
			)}
			<Table className="verdict-table" containerClassName="table-scroll-capped">
				<caption className="sr-only">Contenders ranked by quality</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" className="num">
							#
						</TableHead>
						<TableHead scope="col" icon={UsersIcon}>
							Contender
						</TableHead>
						<TableHead scope="col" icon={CheckCheckIcon}>
							Right answers
						</TableHead>
						<TableHead scope="col" icon={GaugeIcon} className="num">
							{qualityLabel}
						</TableHead>
						<TableHead scope="col" icon={FlagIcon} className="num">
							Vs baseline
						</TableHead>
						<TableHead scope="col" icon={ClockIcon} className="num">
							Latency
						</TableHead>
						{showsCost && (
							<TableHead scope="col" icon={CoinsIcon} className="num">
								Per 100 questions
							</TableHead>
						)}
						<TableHead scope="col">Stands out</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{verdict.rows.map((outcome, position) => {
						const isBest = outcome.contender_id === verdict.best_contender_id;
						const notes = outcomeNotes(outcome);
						const baselineGap =
							outcome.contender_id !== baseline?.contender_id &&
							outcome.quality !== null &&
							baseline?.quality != null
								? outcome.quality - baseline.quality
								: null;
						return (
							<TableRow key={outcome.contender_id}>
								<TableCell className="num mc-mono">{position + 1}</TableCell>
								<TableCell>
									<span className="verdict-contender">{labelOf(outcome)}</span>
								</TableCell>
								<TableCell>
									<span className="experiment-meter-cell verdict-right-answers">
										<Meter
											fraction={
												outcome.question_count
													? outcome.right_answers / outcome.question_count
													: 0
											}
											label={`${outcome.right_answers} of ${outcome.question_count} right`}
											isBest={isBest}
										/>
										<span className="mc-mono">
											{outcome.right_answers}/{outcome.question_count}
										</span>
									</span>
									{notes.length > 0 && (
										<span className="mc-sub run-notes">
											{notes.join(" · ")}
										</span>
									)}
								</TableCell>
								<TableCell
									className="num mc-mono"
									data-best={isBest || undefined}
								>
									{outcome.quality === null
										? "n/a"
										: formatQuality(outcome.quality)}
								</TableCell>
								<TableCell className="num mc-mono">
									{baselineGap === null ? "" : formatPoints(baselineGap)}
								</TableCell>
								<TableCell
									className="num mc-mono"
									data-best={
										outcome.contender_id === verdict.fastest_contender_id ||
										undefined
									}
								>
									{outcome.latency_ms === null
										? "n/a"
										: formatSeconds(outcome.latency_ms)}
								</TableCell>
								{showsCost && (
									<TableCell
										className="num mc-mono"
										data-best={
											outcome.contender_id === verdict.cheapest_contender_id ||
											undefined
										}
									>
										{outcome.cost_usd === null
											? "n/a"
											: formatCostPer100(outcome.cost_usd)}
									</TableCell>
								)}
								<TableCell>
									<Distinctions outcome={outcome} verdict={verdict} />
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
			<p className="hint">
				{rule === "judge"
					? "Right answers: a judge correctness of 50% or more."
					: "Right answers: every check passed."}{" "}
				A failed run or an answer without a score counts as wrong. Best balance
				weighs quality {weights.quality * PERCENT}%, speed{" "}
				{weights.speed * PERCENT}% and cost {weights.cost * PERCENT}%, each
				scaled from the worst to the best contender.
			</p>
		</Panel>
	);
}
