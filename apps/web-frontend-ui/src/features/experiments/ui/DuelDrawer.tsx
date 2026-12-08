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
import type {
	Contender,
	EvaluationCaseResult,
} from "../model/experiment-types";
import { formatStageTime } from "../model/stage-latency";
import {
	type CaseOutcome,
	contenderLabel,
	duel,
	type ScoringRule,
	type TieBreak,
} from "../model/tournament";

interface DuelDrawerProps {
	pair: [Contender, Contender] | null;
	numbers: ReadonlyMap<string, number>;
	cases: readonly EvaluationCaseResult[];
	tieBreak: TieBreak;
	rule: ScoringRule;
	onClose: () => void;
}

const JUDGE_SCORE_MISSING = "the judge gave no score";

function notJudgedText(outcome: CaseOutcome) {
	const unscoredRun =
		outcome.firstQuality === null ? outcome.first : outcome.second;
	return (
		unscoredRun.evaluation?.metric_errors?.correctness_probability ??
		unscoredRun.evaluation_error ??
		JUDGE_SCORE_MISSING
	);
}

function answerReasonText(outcome: CaseOutcome, rule: ScoringRule) {
	if (rule === "gates") return "only one passed every check";
	return `better answer: ${formatPercent(outcome.firstQuality ?? 0)} against ${formatPercent(outcome.secondQuality ?? 0)}`;
}

function reasonText(outcome: CaseOutcome, rule: ScoringRule) {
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

const timeOf = (outcome: CaseOutcome, side: "first" | "second") => {
	const latency = outcome[side].result?.latency_ms;
	return latency === undefined ? "failed" : formatStageTime(latency);
};

function OutcomeTable({
	outcomes,
	rule,
	label,
}: {
	outcomes: readonly CaseOutcome[];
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
					<TableRow key={outcome.caseId}>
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
	outcomes: readonly CaseOutcome[];
	rule: ScoringRule;
	label: string;
}) {
	return (
		<Section icon={icon} title={title} titleId={titleId}>
			<OutcomeTable {...table} />
		</Section>
	);
}

/** One pairing of the win-rate matrix: which cases each contender took, and why. */
export function DuelDrawer({
	pair,
	numbers,
	cases,
	tieBreak,
	rule,
	onClose,
}: DuelDrawerProps) {
	const directory = useStrategyDirectory();
	const [first, second] = pair ?? [];
	const result =
		first && second
			? duel(cases, first.contender_id, second.contender_id, tieBreak, rule)
			: null;
	const firstNumber = first ? (numbers.get(first.contender_id) ?? null) : null;
	const secondNumber = second
		? (numbers.get(second.contender_id) ?? null)
		: null;
	return (
		<SideDrawer
			isOpen={Boolean(result)}
			isWide
			title={`${firstNumber} against ${secondNumber}`}
			description={
				first &&
				second &&
				result &&
				`${contenderLabel(first, directory)} against ${contenderLabel(second, directory)}: ${result.firstWins.length} won, ${result.secondWins.length} lost and ${result.even.length} even on ${result.shared} judged cases${result.notJudged.length ? `, ${result.notJudged.length} not judged` : ""}.`
			}
			onClose={onClose}
		>
			{result && (
				<div className="section-stack">
					<OutcomeSection
						icon={Trophy}
						title={`Won by ${firstNumber}`}
						titleId="duel-first-wins"
						outcomes={result.firstWins}
						rule={rule}
						label={`Cases contender ${firstNumber} won`}
					/>
					<OutcomeSection
						icon={CircleAlert}
						title={`Won by ${secondNumber}`}
						titleId="duel-second-wins"
						outcomes={result.secondWins}
						rule={rule}
						label={`Cases contender ${secondNumber} won`}
					/>
					<OutcomeSection
						icon={Equal}
						title="Even"
						titleId="duel-even"
						outcomes={result.even}
						rule={rule}
						label="Cases neither contender won"
					/>
					<OutcomeSection
						icon={CircleHelp}
						title="Not judged"
						titleId="duel-not-judged"
						outcomes={result.notJudged}
						rule={rule}
						label="Cases the judge could not score"
					/>
				</div>
			)}
		</SideDrawer>
	);
}
