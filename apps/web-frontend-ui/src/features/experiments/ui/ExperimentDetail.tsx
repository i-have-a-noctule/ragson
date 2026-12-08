import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
	Activity,
	CheckCheck,
	Clock,
	Coins,
	Cpu,
	FlaskConical,
	GitCompareArrows,
	Grid3x3,
	ListChecks,
	ListOrdered,
	RefreshCw,
	RotateCcw,
	Swords,
	Trophy,
} from "lucide-react";
import { useState } from "react";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import { useStrategyDirectory } from "@/features/strategies";
import { useTestsets } from "@/features/testsets";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import {
	formatDate,
	formatDateTime,
	formatInt,
	formatPercent,
} from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { useRescoreExperiment } from "../api/experiment-mutations";
import {
	experimentQueryOptions,
	useExperiments,
} from "../api/experiment-queries";
import {
	duelKey,
	duelPair,
	type ExperimentDetailSearch,
} from "../model/experiment-detail-search";
import {
	comparableExperiments,
	EXPERIMENT_STATUS_PILLS,
	experimentProgress,
	isExperimentActive,
} from "../model/experiment-status";
import type {
	Contender,
	Experiment,
	ExperimentSummary,
	RAGResult,
} from "../model/experiment-types";
import { modelsUsedRows } from "../model/models-used";
import { meanStageLatency } from "../model/stage-latency";
import {
	closestRivalry,
	contenderLabel,
	rivalries,
	scoringRuleOf,
	shareDecidedByAnswer,
	standings,
	TIE_BREAKS,
	type TieBreak,
} from "../model/tournament";
import { CaseVerdictTable } from "./CaseVerdictTable";
import { DuelDrawer } from "./DuelDrawer";
import { ScorecardTable } from "./ScorecardTable";
import { StageLatencyChart } from "./StageLatencyChart";
import { StandingsList, WinRateMatrix } from "./TournamentPanels";

const COMPLETED_STATUS = "completed";
const FAILED_STATUS = "failed";
const DEFAULT_TIE_BREAK: TieBreak = "latency";

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

function ModelsUsedTable({ experiment }: { experiment: Experiment }) {
	const rows = modelsUsedRows(experiment.providers_used ?? []);
	if (rows.length === 0) return null;
	return (
		<Panel icon={Cpu} title="Models used" titleId="experiment-models-title">
			<Table>
				<caption className="sr-only">Models this experiment used</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col">Role</TableHead>
						<TableHead scope="col">Model</TableHead>
						<TableHead scope="col">Connection</TableHead>
						<TableHead scope="col">Source</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.map((row) => (
						<TableRow key={`${row.role}|${row.model}|${row.connection}`}>
							<TableHead scope="row">{row.label}</TableHead>
							<TableCell>
								<code>{row.model}</code>
							</TableCell>
							<TableCell>{row.connection}</TableCell>
							<TableCell className="muted">{row.source}</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</Panel>
	);
}

function CompareBlock({
	experiment,
	candidates,
	onCompare,
}: {
	experiment: Experiment;
	candidates: ExperimentSummary[];
	onCompare: (baselineExperimentId: string) => void;
}) {
	const comparable = comparableExperiments(candidates, experiment);
	const [chosenBaselineId, setChosenBaselineId] = useState<string | null>(null);
	const baselineExperimentId =
		chosenBaselineId ?? comparable[0]?.experiment_id ?? null;
	return (
		<Panel
			icon={GitCompareArrows}
			title="Compare with another experiment"
			titleId="experiment-compare-title"
		>
			{comparable.length === 0 ? (
				<p className="hint">
					Run another experiment on this knowledge base to compare.
				</p>
			) : (
				<div className="run-actions">
					<label className="sr-only" htmlFor="experiment-compare-baseline">
						Experiment to compare against
					</label>
					<Select
						value={baselineExperimentId ?? ""}
						onValueChange={setChosenBaselineId}
					>
						<SelectTrigger id="experiment-compare-baseline">
							<SelectValue placeholder="Pick an experiment" />
						</SelectTrigger>
						<SelectContent>
							{comparable.map((candidate) => (
								<SelectItem
									key={candidate.experiment_id}
									value={candidate.experiment_id}
								>
									{candidate.name} · {formatDateTime(candidate.created_at)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Button
						type="button"
						variant="secondary"
						disabled={baselineExperimentId === null}
						onClick={() =>
							baselineExperimentId && onCompare(baselineExperimentId)
						}
					>
						<GitCompareArrows size={14} aria-hidden="true" />
						Compare
					</Button>
				</div>
			)}
		</Panel>
	);
}

function TieBreakSwitch({
	tieBreak,
	onChange,
}: {
	tieBreak: TieBreak;
	onChange: (tieBreak: TieBreak) => void;
}) {
	return (
		<div
			className="segmented segmented-compact"
			role="radiogroup"
			aria-label="Tie-break"
		>
			{TIE_BREAKS.map((option) => (
				<label key={option.id}>
					<input
						type="radio"
						name="experiment_tie_break"
						checked={tieBreak === option.id}
						onChange={() => onChange(option.id)}
					/>
					{option.id === "latency" ? (
						<Clock size={14} aria-hidden="true" />
					) : (
						<Coins size={14} aria-hidden="true" />
					)}
					{option.label}
				</label>
			))}
		</div>
	);
}

const resultsOf = (experiment: Experiment, contender: Contender) =>
	experiment.cases.flatMap((caseResult) =>
		caseResult.runs
			.filter(
				(run) =>
					run.contender_id === contender.contender_id &&
					run.status === "done" &&
					run.result,
			)
			.map((run) => run.result)
			.filter((result): result is RAGResult => Boolean(result)),
	);

interface ExperimentDetailProps {
	experimentId: string;
	search: ExperimentDetailSearch;
}

export function ExperimentDetail({
	experimentId,
	search,
}: ExperimentDetailProps) {
	const directory = useStrategyDirectory();
	const navigate = useNavigate();
	const experimentQuery = useQuery(experimentQueryOptions(experimentId));
	const experiments = useExperiments();
	const testsets = useTestsets();
	const knowledgeBases = useKnowledgeBases();
	const rescore = useRescoreExperiment(experimentId);
	const tieBreak = search.tie ?? DEFAULT_TIE_BREAK;
	const updateSearch = (next: Partial<ExperimentDetailSearch>) =>
		void navigate({
			to: "/experiments/$experimentId",
			params: { experimentId },
			search: { ...search, ...next },
			replace: true,
		});
	const compareWith = (baselineExperimentId: string) =>
		void navigate({
			to: "/experiments/$experimentId",
			params: { experimentId },
			search: { baseline: baselineExperimentId },
		});

	if (experimentQuery.isPending)
		return <span className="skeleton skeleton-node" />;
	if (experimentQuery.isError) {
		return (
			<Alert>
				<span>
					{messageOf(experimentQuery.error, "Could not load this experiment.")}
				</span>
				{isRetryable(experimentQuery.error) && (
					<Button
						type="button"
						variant="quiet"
						onClick={() => void experimentQuery.refetch()}
					>
						<RotateCcw size={14} aria-hidden="true" />
						Try again
					</Button>
				)}
			</Alert>
		);
	}
	const experiment = experimentQuery.data;
	const { contenders, cases } = experiment;
	const isTestsetDeleted =
		testsets.isSuccess &&
		!testsets.data.some(
			(testset) => testset.testset_id === experiment.testset_id,
		);
	const knowledgeBase = knowledgeBases.data?.find(
		(candidate) => candidate.id === experiment.knowledge_base_id,
	);
	const isActive = isExperimentActive(experiment.status);
	const progress = experimentProgress(experiment);
	const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
	const hasCategories = cases.some((caseResult) => caseResult.category != null);
	const judgeNote = experiment.correctness_judge_configured
		? "Correctness comes from Jev comparing each answer with its expected answer."
		: "Correctness is empty because no correctness judge was configured.";
	const isTournament = contenders.length > 1;
	const rule = scoringRuleOf(experiment);
	const ranking = standings(contenders, cases, tieBreak, rule);
	const pairs = rivalries(contenders, cases, tieBreak, rule);
	const champion = ranking[0]?.played ? ranking[0] : null;
	const closest = closestRivalry(pairs);
	const decidedByAnswer = shareDecidedByAnswer(pairs);
	const numbers = new Map(
		contenders.map((contender, position) => [
			contender.contender_id,
			position + 1,
		]),
	);
	const openPair = duelPair(
		search.duel,
		contenders.map((contender) => contender.contender_id),
	);
	const duelContenders = openPair
		? openPair.map((contenderId) =>
				contenders.find((contender) => contender.contender_id === contenderId),
			)
		: [];
	const [duelFirst, duelSecond] = duelContenders;
	const latencyRows = contenders.map((contender, position) => ({
		contenderId: contender.contender_id,
		number: position + 1,
		label: contenderLabel(contender, directory),
		stages: meanStageLatency(resultsOf(experiment, contender)),
	}));
	const hasLatency = latencyRows.some((row) => row.stages.length > 0);

	return (
		<>
			<PageHeader
				icon={FlaskConical}
				title={experiment.name}
				titleId="experiment-detail-title"
				description={
					<span className="experiment-summary-chips">
						<StatusPill status={statusPill.status} label={statusPill.label} />
						<span className="tag">
							Knowledge base:{" "}
							{knowledgeBase
								? displayNameOf(knowledgeBase)
								: experiment.knowledge_base_id}
						</span>
						<span className="tag">
							Testset: {experiment.testset_name}
							{isTestsetDeleted ? " (deleted)" : ""}
						</span>
						<span className="tag">
							{counted(cases.length, "question", "questions")}
						</span>
						<span className="tag">
							{counted(contenders.length, "contender", "contenders")}
						</span>
						{experiment.created_at && (
							<span className="tag">
								{formatDateTime(experiment.created_at)}
							</span>
						)}
						{experiment.rescored_at && (
							<span className="tag tag-changed">
								Re-scored {formatDate(experiment.rescored_at)}
							</span>
						)}
					</span>
				}
				actions={
					<Button
						type="button"
						variant="secondary"
						disabled={isActive || rescore.isPending}
						onClick={() => rescore.mutate()}
					>
						<RefreshCw size={14} aria-hidden="true" />
						Re-score
					</Button>
				}
			/>
			{rescore.isError && (
				<Alert>
					{messageOf(rescore.error, "Could not start the re-score.")}
				</Alert>
			)}
			{experiment.rescore_error && !isActive && (
				<Alert>
					<span>The last re-score failed, so the previous scores stay.</span>
					<span>{experiment.rescore_error}</span>
				</Alert>
			)}
			{experiment.status === FAILED_STATUS && (
				<Alert>
					This experiment failed. Check the backend logs for the failing runs.
				</Alert>
			)}
			<StatTiles label="Tournament summary">
				{isTournament && (
					<StatTile
						icon={Trophy}
						label="Champion"
						tone={champion ? "brand" : undefined}
						value={
							champion
								? `${champion.beaten} W · ${champion.lost} L`
								: "None yet"
						}
						note={
							champion
								? `${champion.number}. ${contenderLabel(champion.contender, directory)}`
								: "Waiting for shared cases"
						}
					/>
				)}
				{isTournament && closest?.duel.winRate != null && (
					<StatTile
						icon={Swords}
						label="Closest rivalry"
						value={formatPercent(closest.duel.winRate)}
						note={`${numbers.get(closest.first.contender_id)} against ${numbers.get(closest.second.contender_id)}`}
					/>
				)}
				{isTournament && decidedByAnswer !== null && (
					<StatTile
						icon={CheckCheck}
						label="Decided by quality"
						value={formatPercent(decidedByAnswer)}
						note={`The tie-break decided the rest (${tieBreak})`}
					/>
				)}
				<StatTile
					icon={Activity}
					label="Answers scored"
					value={`${formatInt(progress.finishedRuns)} / ${formatInt(progress.totalRuns)}`}
					note={
						isActive
							? "The tables update as cases finish"
							: `${formatInt(progress.failedRuns)} failed`
					}
				/>
			</StatTiles>
			{isActive && (
				<div className="field" aria-live="polite">
					<progress
						value={progress.finishedRuns}
						max={progress.totalRuns}
						aria-label="Runs finished"
					/>
				</div>
			)}
			<PanelGrid label="Results">
				{isTournament && (
					<Panel
						icon={Grid3x3}
						title="Win rate, row against column"
						titleId="experiment-win-rate-title"
						span={7}
						aside={
							<TieBreakSwitch
								tieBreak={tieBreak}
								onChange={(tie) => updateSearch({ tie })}
							/>
						}
					>
						<WinRateMatrix
							contenders={contenders}
							cases={cases}
							tieBreak={tieBreak}
							rule={rule}
							onOpenDuel={(firstId, secondId) =>
								updateSearch({ duel: duelKey(firstId, secondId) })
							}
						/>
						<p className="hint">
							{rule === "judge"
								? "A case goes to the higher judge score when the gap is 10 points or more."
								: "Without a judge, a case goes to the answer that passed every check."}{" "}
							Otherwise the {tieBreak === "cost" ? "cheaper" : "faster"} one
							takes it. Violet: the row wins most cases. Select a cell for its
							cases.
						</p>
					</Panel>
				)}
				{isTournament && (
					<Panel
						icon={Trophy}
						title="Standings"
						titleId="experiment-standings-title"
						span={5}
					>
						<StandingsList
							standings={ranking}
							scorecards={experiment.scorecards ?? []}
						/>
						<p className="hint">
							W and L count the opponents beaten and lost to. The meter is the
							average win rate.
						</p>
					</Panel>
				)}
				{hasLatency && (
					<Panel
						icon={Clock}
						title="Latency by stage"
						titleId="experiment-latency-title"
					>
						<StageLatencyChart rows={latencyRows} />
					</Panel>
				)}
				{experiment.status === COMPLETED_STATUS && (
					<Panel
						icon={ListOrdered}
						title="Scoreboard"
						titleId="experiment-scorecards-title"
						aside={
							<span className="mc-sub">
								{judgeNote} Hover a value for its 95% confidence interval.
							</span>
						}
					>
						<ScorecardTable
							scorecards={experiment.scorecards ?? []}
							contenders={contenders}
							baselineContenderId={experiment.baseline_contender_id}
						/>
					</Panel>
				)}
				{!isActive && (
					<Panel
						icon={ListChecks}
						title="Every question"
						titleId="experiment-cases-title"
					>
						<CaseVerdictTable
							contenders={contenders}
							rows={cases}
							groupByCategory={hasCategories}
						/>
					</Panel>
				)}
				<ModelsUsedTable experiment={experiment} />
				{experiment.status === COMPLETED_STATUS && (
					<CompareBlock
						experiment={experiment}
						candidates={experiments.data ?? []}
						onCompare={compareWith}
					/>
				)}
			</PanelGrid>
			<DuelDrawer
				pair={duelFirst && duelSecond ? [duelFirst, duelSecond] : null}
				numbers={numbers}
				cases={cases}
				tieBreak={tieBreak}
				rule={rule}
				onClose={() => updateSearch({ duel: undefined })}
			/>
		</>
	);
}
