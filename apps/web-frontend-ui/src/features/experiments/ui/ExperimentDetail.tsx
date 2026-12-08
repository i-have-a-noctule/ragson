import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
	Activity,
	CheckCheck,
	Clock,
	FlaskConical,
	ListChecks,
	ListOrdered,
	RefreshCw,
	RotateCcw,
	Swords,
	Trophy,
} from "lucide-react";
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
import { useRescoreExperiment } from "../api/experiment-mutations";
import {
	experimentQueryOptions,
	useExperiments,
} from "../api/experiment-queries";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
import {
	EXPERIMENT_STATUS_PILLS,
	experimentProgress,
	isExperimentActive,
} from "../model/experiment-status";
import type {
	Contender,
	Experiment,
	RAGResult,
} from "../model/experiment-types";
import { DEFAULT_RESULT_VIEW } from "../model/result-views";
import { meanStageLatency } from "../model/stage-latency";
import {
	closestRivalry,
	contenderLabel,
	rivalries,
	type ScoringRule,
	scoringRuleOf,
	shareDecidedByAnswer,
	standings,
	type TieBreak,
} from "../model/tournament";
import { CaseVerdictTable } from "./CaseVerdictTable";
import { OverviewView } from "./OverviewView";
import { ResultTabs } from "./ResultTabs";
import { ScorecardTable } from "./ScorecardTable";
import { StageLatencyChart } from "./StageLatencyChart";

const COMPLETED_STATUS = "completed";
const FAILED_STATUS = "failed";
const DEFAULT_TIE_BREAK: TieBreak = "latency";

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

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

function TournamentTiles({
	experiment,
	tieBreak,
	rule,
	numbers,
}: {
	experiment: Experiment;
	tieBreak: TieBreak;
	rule: ScoringRule;
	numbers: ReadonlyMap<string, number>;
}) {
	const directory = useStrategyDirectory();
	const { contenders, cases } = experiment;
	const isTournament = contenders.length > 1;
	const progress = experimentProgress(experiment);
	const ranking = standings(contenders, cases, tieBreak, rule);
	const pairs = rivalries(contenders, cases, tieBreak, rule);
	const champion = ranking[0]?.played ? ranking[0] : null;
	const closest = closestRivalry(pairs);
	const decidedByAnswer = shareDecidedByAnswer(pairs);
	return (
		<StatTiles label="Tournament summary">
			{isTournament && (
				<StatTile
					icon={Trophy}
					label="Champion"
					tone={champion ? "brand" : undefined}
					value={
						champion ? `${champion.beaten} W · ${champion.lost} L` : "None yet"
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
					isExperimentActive(experiment.status)
						? "The tables update as cases finish"
						: `${formatInt(progress.failedRuns)} failed`
				}
			/>
		</StatTiles>
	);
}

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
	const view = search.view ?? DEFAULT_RESULT_VIEW;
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
	const rule = scoringRuleOf(experiment);
	const numbers = new Map(
		contenders.map((contender, position) => [
			contender.contender_id,
			position + 1,
		]),
	);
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
			<TournamentTiles
				experiment={experiment}
				tieBreak={tieBreak}
				rule={rule}
				numbers={numbers}
			/>
			{isActive && (
				<div className="field" aria-live="polite">
					<progress
						value={progress.finishedRuns}
						max={progress.totalRuns}
						aria-label="Runs finished"
					/>
				</div>
			)}
			<ResultTabs
				view={view}
				onViewChange={(nextView) => updateSearch({ view: nextView })}
			>
				{view === "overview" && (
					<OverviewView
						experiment={experiment}
						tieBreak={tieBreak}
						rule={rule}
						numbers={numbers}
						search={search}
						onSearch={updateSearch}
						comparisonCandidates={experiments.data ?? []}
						onCompare={compareWith}
					/>
				)}
				{view === "scoreboard" && experiment.status === COMPLETED_STATUS && (
					<PanelGrid label="Scoreboard">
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
					</PanelGrid>
				)}
				{view === "latency" && hasLatency && (
					<PanelGrid label="Latency">
						<Panel
							icon={Clock}
							title="Latency by stage"
							titleId="experiment-latency-title"
						>
							<StageLatencyChart rows={latencyRows} />
						</Panel>
					</PanelGrid>
				)}
				{view === "questions" && !isActive && (
					<PanelGrid label="Questions">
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
					</PanelGrid>
				)}
			</ResultTabs>
		</>
	);
}
