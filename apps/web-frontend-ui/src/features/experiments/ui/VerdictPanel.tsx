import {
	CheckCheck,
	Clock,
	Coins,
	Flag,
	type LucideIcon,
	Scale,
	Target,
	Trophy,
	Users,
	Zap,
} from "lucide-react";
import { useStrategyDirectory } from "@/features/strategies";
import { formatSeconds } from "@/shared/lib/format";
import { Meter, Panel } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { contenderLabel } from "../model/contender-labels";
import type {
	Contender,
	ContenderOutcome,
	ScoringRule,
	Verdict,
} from "../model/experiment-types";
import { contenderById } from "../model/report-contenders";
import {
	formatCostPer100,
	formatPoints,
	formatQuality,
	outcomeOf,
	verdictText,
} from "../model/verdict";

function DistinctionTag({
	icon: Icon,
	label,
	isBrand = true,
}: {
	icon: LucideIcon;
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
				<DistinctionTag icon={Target} label="Best quality" />
			)}
			{contenderId === verdict.fastest_contender_id && (
				<DistinctionTag icon={Zap} label="Fastest" />
			)}
			{contenderId === verdict.cheapest_contender_id && (
				<DistinctionTag icon={Coins} label="Cheapest" />
			)}
			{contenderId === verdict.balanced_contender_id && (
				<DistinctionTag icon={Scale} label="Best balance" />
			)}
			{contenderId === verdict.baseline_contender_id && (
				<DistinctionTag icon={Flag} label="Baseline" isBrand={false} />
			)}
		</span>
	);
}

const PERCENT = 100;

/** The answer first: who answers best and by how much, then every contender ranked by quality. */
export function VerdictPanel({
	verdict,
	contenders,
	rule,
}: {
	verdict: Verdict;
	contenders: readonly Contender[];
	rule: ScoringRule;
}) {
	const directory = useStrategyDirectory();
	const byId = contenderById(contenders);
	const labelOf = (outcome: ContenderOutcome) => {
		const contender = byId.get(outcome.contender_id);
		return contender
			? contenderLabel(contender, directory)
			: outcome.contender_id;
	};
	const text = verdictText(verdict, labelOf, rule);
	const qualityLabel = rule === "judge" ? "Correct" : "Passed";
	const showsCost = verdict.rows.some((outcome) => outcome.cost_usd !== null);
	const baseline = outcomeOf(verdict, verdict.baseline_contender_id);
	const weights = verdict.balance_weights;
	return (
		<Panel icon={Trophy} title="Verdict" titleId="experiment-verdict-title">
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
						<TableHead scope="col" icon={Users}>
							Contender
						</TableHead>
						<TableHead scope="col" icon={CheckCheck}>
							Right answers
						</TableHead>
						<TableHead scope="col" icon={Target} className="num">
							{qualityLabel}
						</TableHead>
						<TableHead scope="col" icon={Flag} className="num">
							Vs baseline
						</TableHead>
						<TableHead scope="col" icon={Clock} className="num">
							Latency
						</TableHead>
						{showsCost && (
							<TableHead scope="col" icon={Coins} className="num">
								Per 100 q
							</TableHead>
						)}
						<TableHead scope="col">Stands out</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{verdict.rows.map((outcome, position) => {
						const isBest = outcome.contender_id === verdict.best_contender_id;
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
									<span className="verdict-contender">
										<span className="mc-mono mc-sub">{outcome.number}.</span>{" "}
										{labelOf(outcome)}
									</span>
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
				Best balance weighs quality {weights.quality * PERCENT}%, speed{" "}
				{weights.speed * PERCENT}% and cost {weights.cost * PERCENT}%, each
				scaled from the worst to the best contender.
			</p>
		</Panel>
	);
}
