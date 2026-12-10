import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
	Activity,
	CheckCheck,
	FlaskConical,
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
import { PERCENT_MAX } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { StatusPill } from "@/shared/ui/StatusPill";
import { useRescoreExperiment } from "../api/experiment-mutations";
import {
	experimentQueryOptions,
	experimentReportQueryOptions,
	useExperiments,
} from "../api/experiment-queries";
import { contenderLabel } from "../model/contender-labels";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
import {
	EXPERIMENT_STATUS_PILLS,
	isExperimentActive,
} from "../model/experiment-status";
import type {
	Experiment,
	ExperimentReport,
	TieBreak,
} from "../model/experiment-types";
import { contenderById } from "../model/report-contenders";
import { DEFAULT_RESULT_VIEW } from "../model/result-views";
import { scoringRuleOf } from "../model/run-quality";
import { DEFAULT_TIE_BREAK } from "../model/tie-break";
import { CategoriesView } from "./CategoriesView";
import { LatencyView } from "./LatencyView";
import { OverviewView } from "./OverviewView";
import { QuestionsView } from "./QuestionsView";
import { ReportGate } from "./ReportGate";
import { ResultTabs } from "./ResultTabs";
import { ScoreboardView } from "./ScoreboardView";

const FAILED_STATUS = "failed";

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

function TournamentTiles({
	experiment,
	report,
	numbers,
}: {
	experiment: Experiment;
	report: ExperimentReport;
	numbers: ReadonlyMap<string, number>;
}) {
	const directory = useStrategyDirectory();
	const contenders = contenderById(experiment.contenders);
	const isTournament = experiment.contenders.length > 1;
	const { progress, closest_rivalry: closest } = report;
	const champion = report.standings[0]?.played ? report.standings[0] : null;
	const championContender = champion
		? contenders.get(champion.contender_id)
		: undefined;
	const closestWinRate = closest
		? (report.rivalries.find(
				(rivalry) =>
					rivalry.first_contender_id === closest.first_contender_id &&
					rivalry.second_contender_id === closest.second_contender_id,
			)?.win_rate ?? null)
		: null;
	const decidedByAnswer = report.share_decided_by_answer;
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
						champion && championContender
							? `${champion.number}. ${contenderLabel(championContender, directory)}`
							: "Waiting for shared cases"
					}
				/>
			)}
			{isTournament && closest && closestWinRate !== null && (
				<StatTile
					icon={Swords}
					label="Closest rivalry"
					value={formatPercent(closestWinRate)}
					note={`${numbers.get(closest.first_contender_id)} against ${numbers.get(closest.second_contender_id)}`}
				/>
			)}
			{isTournament && decidedByAnswer !== null && (
				<StatTile
					icon={CheckCheck}
					label="Decided by quality"
					value={formatPercent(decidedByAnswer)}
					note={`The tie-break decided the rest (${report.tie_break})`}
				/>
			)}
			<StatTile
				icon={Activity}
				label="Answers scored"
				value={`${formatInt(progress.finished_runs)} / ${formatInt(progress.total_runs)}`}
				note={
					isExperimentActive(experiment.status)
						? "The tables update as cases finish"
						: `${formatInt(progress.failed_runs)} failed`
				}
			/>
		</StatTiles>
	);
}

function RunsProgress({ report }: { report: ExperimentReport }) {
	const { finished_runs: finishedRuns, total_runs: totalRuns } =
		report.progress;
	return (
		<ProgressBar
			motion="merge"
			percent={
				totalRuns === 0 ? null : (finishedRuns / totalRuns) * PERCENT_MAX
			}
			label="Runs finished"
			caption={`${formatInt(finishedRuns)} / ${formatInt(totalRuns)} runs finished`}
		/>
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
	const navigate = useNavigate();
	const experimentQuery = useQuery(experimentQueryOptions(experimentId));
	const tieBreak: TieBreak = search.tie ?? DEFAULT_TIE_BREAK;
	const reportQuery = useQuery(
		experimentReportQueryOptions(experimentId, tieBreak),
	);
	const experiments = useExperiments();
	const testsets = useTestsets();
	const knowledgeBases = useKnowledgeBases();
	const rescore = useRescoreExperiment(experimentId);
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
		return <Loader size="page" motion="merge" label="Loading the experiment" />;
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
	const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
	const rule = scoringRuleOf(experiment);
	const numbers = new Map(
		contenders.map((contender, position) => [
			contender.contender_id,
			position + 1,
		]),
	);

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
							Test set: {experiment.testset_name}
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
						{rescore.isPending ? (
							<Loader
								size="inline"
								motion="swap"
								label="Starting the re-score"
							/>
						) : (
							<RefreshCw size={14} aria-hidden="true" />
						)}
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
			<ReportGate query={reportQuery} label="Loading the tournament summary">
				{(report) => (
					<>
						<TournamentTiles
							experiment={experiment}
							report={report}
							numbers={numbers}
						/>
						{isActive && <RunsProgress report={report} />}
					</>
				)}
			</ReportGate>
			<ResultTabs
				view={view}
				onViewChange={(nextView) => updateSearch({ view: nextView })}
			>
				{view === "overview" && (
					<OverviewView
						experiment={experiment}
						reportQuery={reportQuery}
						tieBreak={tieBreak}
						rule={rule}
						numbers={numbers}
						search={search}
						onSearch={updateSearch}
						comparisonCandidates={experiments.data ?? []}
						onCompare={compareWith}
					/>
				)}
				{view === "scoreboard" && <ScoreboardView experiment={experiment} />}
				{view === "latency" && (
					<LatencyView experiment={experiment} numbers={numbers} />
				)}
				{view === "categories" && (
					<CategoriesView
						experiment={experiment}
						reportQuery={reportQuery}
						metric={search.metric}
						onSearch={updateSearch}
					/>
				)}
				{view === "questions" && (
					<QuestionsView
						experiment={experiment}
						rule={rule}
						filter={search.questions}
						order={search.order}
						comparedQuestionId={search.question}
						onSearch={updateSearch}
					/>
				)}
			</ResultTabs>
		</>
	);
}
