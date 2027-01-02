import { useQuery } from "@tanstack/react-query";
import { formatCost, formatPercent } from "@/shared/lib/format";
import {
	CircleHelpIcon,
	EqualIcon,
	type IconComponent,
	TrophyIcon,
} from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { experimentDuelQueryOptions } from "../api/experiment-queries";
import { type DuelCase, duelCaseGroups } from "../model/duel-cases";
import { hasEstimatedCost } from "../model/estimated-cost";
import { isExperimentActive } from "../model/experiment-status";
import type {
	Contender,
	Experiment,
	ScoringRule,
	StrategyRun,
	TieBreak,
} from "../model/experiment-types";
import { formatStageTime } from "../model/stage-latency";
import { ReportGate } from "./ReportGate";

interface DuelDrawerProps {
	experiment: Experiment;
	pair: [Contender, Contender] | null;
	names: ReadonlyMap<string, string>;
	tieBreak: TieBreak;
	rule: ScoringRule;
	onClose: () => void;
}

const JUDGE_SCORE_MISSING = "the judge gave no score";

function notJudgedText(outcome: DuelCase) {
	const unscoredRun =
		outcome.first_quality === null ? outcome.first : outcome.second;
	return (
		unscoredRun.evaluation?.metric_errors?.correctness_probability ??
		unscoredRun.evaluation_error ??
		JUDGE_SCORE_MISSING
	);
}

function answerReasonText(outcome: DuelCase, rule: ScoringRule) {
	if (rule === "gates") return "only one passed every check";
	return `better answer: ${formatPercent(outcome.first_quality ?? 0)} against ${formatPercent(outcome.second_quality ?? 0)}`;
}

const tieBreakValueOf = (run: StrategyRun, tieBreak: TieBreak) =>
	tieBreak === "latency"
		? run.result?.latency_ms
		: run.result?.token_usage.cost_usd;

function reasonText(outcome: DuelCase, rule: ScoringRule) {
	if (outcome.reason === "not_judged") return notJudgedText(outcome);
	if (outcome.reason === "answer") return answerReasonText(outcome, rule);
	const sameQuality =
		rule === "judge" &&
		outcome.first_quality !== null &&
		outcome.second_quality !== null
			? `same quality (${formatPercent(outcome.first_quality)} and ${formatPercent(outcome.second_quality)}), `
			: "";
	if (outcome.reason === "even") return `${sameQuality}even`;
	const firstValue = tieBreakValueOf(outcome.first, outcome.reason);
	const secondValue = tieBreakValueOf(outcome.second, outcome.reason);
	if (firstValue == null || secondValue == null)
		return outcome.reason === "latency"
			? "the other run failed"
			: "cost not reported";
	const gap = Math.abs(firstValue - secondValue);
	return outcome.reason === "latency"
		? `${sameQuality}faster by ${formatStageTime(gap)}`
		: `${sameQuality}cheaper by ${formatCost(gap, hasEstimatedCost(outcome.first) || hasEstimatedCost(outcome.second))}`;
}

const tieValueText = (run: StrategyRun, tieBreak: TieBreak) => {
	if (!run.result) return "failed";
	return tieBreak === "latency"
		? formatStageTime(run.result.latency_ms)
		: formatCost(run.result.token_usage.cost_usd, hasEstimatedCost(run));
};

function OutcomeTable({
	outcomes,
	rule,
	tieBreak,
	label,
}: {
	outcomes: readonly DuelCase[];
	rule: ScoringRule;
	tieBreak: TieBreak;
	label: string;
}) {
	if (outcomes.length === 0) return <p className="hint">None.</p>;
	return (
		<Table>
			<caption className="sr-only">{label}</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col">Question</TableHead>
					<TableHead scope="col">Why</TableHead>
					<TableHead scope="col">
						{tieBreak === "latency" ? "Time of each" : "Cost of each"}
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{outcomes.map((outcome) => (
					<TableRow key={outcome.case_id}>
						<TableHead scope="row" className="duel-question">
							{outcome.question}
						</TableHead>
						<TableCell>
							<span
								className={
									outcome.reason === "answer" ? "tag tag-changed" : "tag"
								}
							>
								{reasonText(outcome, rule)}
							</span>
						</TableCell>
						<TableCell className="mc-mono">
							{tieValueText(outcome.first, tieBreak)} ·{" "}
							{tieValueText(outcome.second, tieBreak)}
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}

function OutcomeSection({
	icon,
	title,
	titleId,
	...table
}: {
	icon: IconComponent;
	title: string;
	titleId: string;
	outcomes: readonly DuelCase[];
	rule: ScoringRule;
	tieBreak: TieBreak;
	label: string;
}) {
	return (
		<Section icon={icon} title={title} titleId={titleId}>
			<OutcomeTable {...table} />
		</Section>
	);
}

function OpenDuelDrawer({
	experiment,
	pair: [first, second],
	names,
	tieBreak,
	rule,
	onClose,
}: DuelDrawerProps & { pair: [Contender, Contender] }) {
	const duelQuery = useQuery(
		experimentDuelQueryOptions(
			experiment.experiment_id,
			{
				firstContenderId: first.contender_id,
				secondContenderId: second.contender_id,
			},
			tieBreak,
			isExperimentActive(experiment.status),
		),
	);
	const groups = duelQuery.data
		? duelCaseGroups(duelQuery.data, experiment.cases)
		: null;
	const firstName = names.get(first.contender_id) ?? "";
	const secondName = names.get(second.contender_id) ?? "";
	return (
		<SideDrawer
			isOpen
			isWide
			title={`${firstName} against ${secondName}`}
			description={
				groups &&
				duelQuery.data &&
				`${firstName}: ${groups.firstWins.length} won, ${groups.secondWins.length} lost and ${groups.even.length} even on ${duelQuery.data.shared} judged cases${groups.notJudged.length ? `, ${groups.notJudged.length} not judged` : ""}.`
			}
			onClose={onClose}
		>
			<ReportGate query={duelQuery} label="Loading the cases of this pairing">
				{() =>
					groups && (
						<div className="section-stack">
							<OutcomeSection
								icon={TrophyIcon}
								title={`Won by ${firstName}`}
								titleId="duel-first-wins"
								outcomes={groups.firstWins}
								rule={rule}
								tieBreak={tieBreak}
								label={`Cases ${firstName} won`}
							/>
							<OutcomeSection
								icon={TrophyIcon}
								title={`Won by ${secondName}`}
								titleId="duel-second-wins"
								outcomes={groups.secondWins}
								rule={rule}
								tieBreak={tieBreak}
								label={`Cases ${secondName} won`}
							/>
							<OutcomeSection
								icon={EqualIcon}
								title="Even"
								titleId="duel-even"
								outcomes={groups.even}
								rule={rule}
								tieBreak={tieBreak}
								label="Cases neither contender won"
							/>
							<OutcomeSection
								icon={CircleHelpIcon}
								title="Not judged"
								titleId="duel-not-judged"
								outcomes={groups.notJudged}
								rule={rule}
								tieBreak={tieBreak}
								label="Cases the judge could not score"
							/>
						</div>
					)
				}
			</ReportGate>
		</SideDrawer>
	);
}

/** One pairing of the win-rate matrix: which cases each contender took, and why. */
export function DuelDrawer(props: DuelDrawerProps) {
	if (props.pair === null)
		return (
			<SideDrawer isOpen={false} title="" onClose={props.onClose}>
				{null}
			</SideDrawer>
		);
	return <OpenDuelDrawer {...props} pair={props.pair} />;
}
