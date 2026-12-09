import { useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import { CircleAlert, CircleHelp, Equal, Trophy } from "lucide-react";
import { useStrategyDirectory } from "@/features/strategies";
import { formatCost, formatPercent } from "@/shared/lib/format";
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
import { contenderLabel } from "../model/contender-labels";
import { type DuelCase, duelCaseGroups } from "../model/duel-cases";
import { isExperimentActive } from "../model/experiment-status";
import type {
	Contender,
	Experiment,
	ScoringRule,
	TieBreak,
} from "../model/experiment-types";
import { formatStageTime } from "../model/stage-latency";
import { ReportGate } from "./ReportGate";

interface DuelDrawerProps {
	experiment: Experiment;
	pair: [Contender, Contender] | null;
	numbers: ReadonlyMap<string, number>;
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

function reasonText(outcome: DuelCase, rule: ScoringRule) {
	if (outcome.reason === "not_judged") return notJudgedText(outcome);
	if (outcome.reason === "answer") return answerReasonText(outcome, rule);
	if (outcome.reason === "even") return "even";
	const firstValue =
		outcome.reason === "latency"
			? outcome.first.result?.latency_ms
			: outcome.first.result?.token_usage.cost_usd;
	const secondValue =
		outcome.reason === "latency"
			? outcome.second.result?.latency_ms
			: outcome.second.result?.token_usage.cost_usd;
	if (firstValue == null || secondValue == null)
		return outcome.reason === "latency"
			? "the other run failed"
			: "cost not reported";
	const gap = Math.abs(firstValue - secondValue);
	return outcome.reason === "latency"
		? `faster by ${formatStageTime(gap)}`
		: `cheaper by ${formatCost(gap)}`;
}

const timeOf = (outcome: DuelCase, side: "first" | "second") => {
	const latency = outcome[side].result?.latency_ms;
	return latency === undefined ? "failed" : formatStageTime(latency);
};

function OutcomeTable({
	outcomes,
	rule,
	label,
}: {
	outcomes: readonly DuelCase[];
	rule: ScoringRule;
	label: string;
}) {
	if (outcomes.length === 0) return <p className="hint">None.</p>;
	return (
		<Table containerClassName="table-scroll-capped">
			<caption className="sr-only">{label}</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col">Question</TableHead>
					<TableHead scope="col">Why</TableHead>
					<TableHead scope="col">Latency, row then column</TableHead>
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
							{timeOf(outcome, "first")} · {timeOf(outcome, "second")}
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
	icon: LucideIcon;
	title: string;
	titleId: string;
	outcomes: readonly DuelCase[];
	rule: ScoringRule;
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
	numbers,
	tieBreak,
	rule,
	onClose,
}: DuelDrawerProps & { pair: [Contender, Contender] }) {
	const directory = useStrategyDirectory();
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
	const firstNumber = numbers.get(first.contender_id) ?? null;
	const secondNumber = numbers.get(second.contender_id) ?? null;
	return (
		<SideDrawer
			isOpen
			isWide
			title={`${firstNumber} against ${secondNumber}`}
			description={
				groups &&
				duelQuery.data &&
				`${contenderLabel(first, directory)} against ${contenderLabel(second, directory)}: ${groups.firstWins.length} won, ${groups.secondWins.length} lost and ${groups.even.length} even on ${duelQuery.data.shared} judged cases${groups.notJudged.length ? `, ${groups.notJudged.length} not judged` : ""}.`
			}
			onClose={onClose}
		>
			<ReportGate query={duelQuery} label="Loading the cases of this pairing">
				{(report) => {
					const { firstWins, secondWins, even, notJudged } = duelCaseGroups(
						report,
						experiment.cases,
					);
					return (
						<div className="section-stack">
							<OutcomeSection
								icon={Trophy}
								title={`Won by ${firstNumber}`}
								titleId="duel-first-wins"
								outcomes={firstWins}
								rule={rule}
								label={`Cases contender ${firstNumber} won`}
							/>
							<OutcomeSection
								icon={CircleAlert}
								title={`Won by ${secondNumber}`}
								titleId="duel-second-wins"
								outcomes={secondWins}
								rule={rule}
								label={`Cases contender ${secondNumber} won`}
							/>
							<OutcomeSection
								icon={Equal}
								title="Even"
								titleId="duel-even"
								outcomes={even}
								rule={rule}
								label="Cases neither contender won"
							/>
							<OutcomeSection
								icon={CircleHelp}
								title="Not judged"
								titleId="duel-not-judged"
								outcomes={notJudged}
								rule={rule}
								label="Cases the judge could not score"
							/>
						</div>
					);
				}}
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
