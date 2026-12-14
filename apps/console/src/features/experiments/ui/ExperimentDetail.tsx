import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import { useStrategyDirectory } from "@/features/strategies";
import { useTestsets } from "@/features/testsets";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import {
	formatDate,
	formatDateTime,
	formatInt,
	formatSeconds,
} from "@/shared/lib/format";
import { PERCENT_MAX } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	ActivityIcon,
	ClockIcon,
	CoinsIcon,
	FlaskIcon,
	GaugeIcon,
	RefreshIcon,
	RotateCcwIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { StatusPill } from "@/shared/ui/StatusPill";
import { useCancelExperiment } from "../api/experiment-mutations";
import {
	experimentQueryOptions,
	experimentReportQueryOptions,
	useExperiments,
} from "../api/experiment-queries";
import { contenderNamesOf } from "../model/contender-labels";
import {
	customMetricLabel,
	evaluatorOfMetric,
	evaluatorsOf,
	isCustomMetric,
} from "../model/custom-metrics";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
import {
	EXPERIMENT_STATUS_PILLS,
	isExperimentActive,
	isRescoreCancelled,
} from "../model/experiment-status";
import type {
	Experiment,
	ExperimentReport,
	ScoringRule,
	TieBreak,
} from "../model/experiment-types";
import { failedRunsOf } from "../model/failed-runs";
import { explainedTopicOf } from "../model/metric-explainers";
import { DEFAULT_RESULT_VIEW, TIE_BREAK_VIEWS } from "../model/result-views";
import { scoringRuleOf } from "../model/run-quality";
import { DEFAULT_TIE_BREAK } from "../model/tie-break";
import {
	formatCostPer100,
	formatPoints,
	formatQuality,
	outcomeOf,
	tooCloseLeaders,
} from "../model/verdict";
import { CategoriesView } from "./CategoriesView";
import { CompareWithPicker } from "./CompareWithPicker";
import { ContenderKey } from "./ContenderKey";
import { ExperimentDetailsView } from "./ExperimentDetailsView";
import { LatencyView } from "./LatencyView";
import { MetricExplainerDrawer } from "./MetricExplainerDrawer";
import { OverviewView } from "./OverviewView";
import { QuestionsView } from "./QuestionsView";
import { ReportGate } from "./ReportGate";
import { RescoreDrawer } from "./RescoreDrawer";
import { ResultTabs } from "./ResultTabs";
import { ScoreboardView } from "./ScoreboardView";
import { SetupView } from "./SetupView";
import { TieBreakSwitch } from "./TieBreakSwitch";
import { useContenderIdentities } from "./useContenderIdentities";

const FAILED_STATUS = "failed";
const CANCELLED_STATUS = "cancelled";
const SHOWN_FAILED_RUNS = 5;

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

/** The figure strip: the verdict in numbers, best quality first, never a win-loss record. */
function VerdictTiles({
	experiment,
	report,
	rule,
	names,
}: {
	experiment: Experiment;
	report: ExperimentReport;
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
}) {
	const { verdict, progress } = report;
	const best = outcomeOf(verdict, verdict.best_contender_id);
	const leaders = tooCloseLeaders(verdict);
	const shown = best ?? leaders?.[0] ?? null;
	const baseline = outcomeOf(verdict, verdict.baseline_contender_id);
	const fastest = outcomeOf(verdict, verdict.fastest_contender_id);
	const cheapest = outcomeOf(verdict, verdict.cheapest_contender_id);
	const isComparison = verdict.rows.length > 1;
	const nameOf = (contenderId: string) => names.get(contenderId) ?? "";
	const bestGap =
		best &&
		best.quality != null &&
		baseline?.quality != null &&
		baseline.contender_id !== best.contender_id &&
		isComparison
			? `${formatPoints(best.quality - baseline.quality)} vs baseline`
			: null;
	return (
		<StatTiles label="Verdict in numbers">
			<StatTile
				icon={GaugeIcon}
				label={rule === "judge" ? "Best correct" : "Best passed"}
				tone={best ? "brand" : undefined}
				value={
					shown?.quality != null ? formatQuality(shown.quality) : "None yet"
				}
				note={
					leaders && !best
						? `Too close to call: ${nameOf(leaders[0].contender_id)} and ${nameOf(leaders[1].contender_id)}`
						: best
							? [nameOf(best.contender_id), bestGap].filter(Boolean).join(" · ")
							: "Waiting for scored answers"
				}
			/>
			{fastest?.latency_ms != null && isComparison && (
				<StatTile
					icon={ClockIcon}
					label="Fastest"
					value={formatSeconds(fastest.latency_ms)}
					note={nameOf(fastest.contender_id)}
				/>
			)}
			{cheapest?.cost_usd != null && isComparison && (
				<StatTile
					icon={CoinsIcon}
					label="Cheapest per 100 questions"
					value={formatCostPer100(cheapest.cost_usd)}
					note={nameOf(cheapest.contender_id)}
				/>
			)}
			<StatTile
				icon={ActivityIcon}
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

/** The failed runs named in the alert, so the cause never needs the backend logs. */
function FailedRunsAlert({
	experiment,
	names,
}: {
	experiment: Experiment;
	names: ReadonlyMap<string, string>;
}) {
	const failedRuns = failedRunsOf(experiment.cases);
	const isFailed = experiment.status === FAILED_STATUS;
	if (!isFailed && failedRuns.length === 0) return null;
	const shown = failedRuns.slice(0, SHOWN_FAILED_RUNS);
	const hiddenCount = failedRuns.length - shown.length;
	return (
		<Alert>
			<span>
				{isFailed
					? `This experiment failed${experiment.error ? `: ${experiment.error}` : ""}.`
					: `${counted(failedRuns.length, "run", "runs")} failed and count as wrong answers.`}
				{failedRuns.length === 0 &&
					!experiment.error &&
					" No run recorded an error, so the failure happened before the first case."}
			</span>
			{shown.length > 0 && (
				<ul className="failed-runs">
					{shown.map((failedRun) => (
						<li key={failedRun.key}>
							<strong>{names.get(failedRun.contenderId)}</strong>:{" "}
							{failedRun.question}
							<span className="failed-run-error" title={failedRun.error}>
								{failedRun.error}
							</span>
						</li>
					))}
				</ul>
			)}
			{hiddenCount > 0 && (
				<span>
					{counted(hiddenCount, "more failed run", "more failed runs")} on the
					Questions tab.
				</span>
			)}
		</Alert>
	);
}

function RescoreOutcomeAlert({ experiment }: { experiment: Experiment }) {
	if (!experiment.rescore_error) return null;
	if (isRescoreCancelled(experiment))
		return (
			<Alert tone="notice">
				<span>
					The last re-score was cancelled, so the previous scores stay.
				</span>
			</Alert>
		);
	return (
		<Alert>
			<span>The last re-score failed, so the previous scores stay.</span>
			<span>{experiment.rescore_error}</span>
		</Alert>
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
	const cancelExperiment = useCancelExperiment(experimentId);
	const directory = useStrategyDirectory();
	const experimentQuery = useQuery(experimentQueryOptions(experimentId));
	const names = contenderNamesOf(
		experimentQuery.data?.contenders ?? [],
		directory,
	);
	const identities = useContenderIdentities(experimentQuery.data, directory);
	const tieBreak: TieBreak = search.tie ?? DEFAULT_TIE_BREAK;
	const reportQuery = useQuery(
		experimentReportQueryOptions(experimentId, tieBreak),
	);
	const experiments = useExperiments();
	const testsets = useTestsets();
	const knowledgeBases = useKnowledgeBases();
	const view = search.view ?? DEFAULT_RESULT_VIEW;
	const updateSearch = (next: Partial<ExperimentDetailSearch>) =>
		void navigate({
			to: "/experiments/$experimentId",
			params: { experimentId },
			search: { ...search, ...next },
			replace: true,
		});
	const openExplainer = (topic: string) => updateSearch({ explain: topic });
	// A drawer never opens over another drawer, even when a shared link names both.
	const isOtherDrawerOpen =
		search.question !== undefined ||
		search.duel !== undefined ||
		search.rescore !== undefined;
	const compareWith = (otherExperimentId: string) =>
		void navigate({
			to: "/experiments/$experimentId",
			params: { experimentId },
			search: {
				compare: otherExperimentId,
				fromTestset: search.fromTestset,
				knowledgeBase: search.knowledgeBase,
			},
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
						<RotateCcwIcon size={14} aria-hidden="true" />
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
	const isCancelledWithoutScores =
		experiment.status === CANCELLED_STATUS &&
		(experiment.scorecards ?? []).length === 0;
	const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
	const rule = scoringRuleOf(experiment);
	const scoredAnswers = cases
		.flatMap((caseResult) => caseResult.runs)
		.filter((run) => run.status === "done").length;
	const evaluators = evaluatorsOf(experiment);
	const explainedCustomMetric =
		search.explain !== undefined &&
		!isOtherDrawerOpen &&
		isCustomMetric(search.explain)
			? {
					label: customMetricLabel(search.explain, evaluators),
					evaluator: evaluatorOfMetric(search.explain, evaluators),
				}
			: null;
	const facts = [
		knowledgeBase
			? displayNameOf(knowledgeBase)
			: (experiment.knowledge_base_id ?? null),
		`${experiment.testset_name}${isTestsetDeleted ? " (deleted)" : ""}`,
		counted(cases.length, "question", "questions"),
		counted(contenders.length, "contender", "contenders"),
		experiment.created_at ? formatDateTime(experiment.created_at) : null,
		experiment.rescored_at
			? `re-scored ${formatDate(experiment.rescored_at)}`
			: null,
	].filter(Boolean);

	return (
		<>
			<PageHeader
				icon={FlaskIcon}
				title={experiment.name}
				titleId="experiment-detail-title"
				description={
					<span className="experiment-summary-line">
						<StatusPill status={statusPill.status} label={statusPill.label} />
						<span>{facts.join(" · ")}</span>
					</span>
				}
				actions={
					<>
						{experiment.status === "completed" && (
							<CompareWithPicker
								experiment={experiment}
								candidates={experiments.data ?? []}
								onCompare={compareWith}
							/>
						)}
						{isActive ? (
							<ConfirmButton
								label="Cancel"
								confirmLabel="Cancel this job"
								confirmNote="Finished answers stay. Unfinished runs stop now."
								tone="danger"
								labelIcon={XIcon}
								onConfirm={async () => {
									await cancelExperiment.mutateAsync();
								}}
							/>
						) : (
							<Button
								type="button"
								variant="quiet"
								onClick={() => updateSearch({ rescore: 1 })}
							>
								<RefreshIcon size={14} aria-hidden="true" />
								Re-score
							</Button>
						)}
					</>
				}
			/>
			{cancelExperiment.isError && isActive && (
				<Alert>
					<span>
						{messageOf(cancelExperiment.error, "Could not cancel this job.")}
					</span>
				</Alert>
			)}
			{!isActive && <RescoreOutcomeAlert experiment={experiment} />}
			{isCancelledWithoutScores && (
				<Alert tone="notice">
					<span>
						This experiment was cancelled, so its contenders did not answer the
						same questions and none wins. Re-score ranks the answers that
						finished.
					</span>
				</Alert>
			)}
			{!isActive && <FailedRunsAlert experiment={experiment} names={names} />}
			<ReportGate query={reportQuery} label="Loading the verdict">
				{(report) => (
					<>
						<VerdictTiles
							experiment={experiment}
							report={report}
							rule={rule}
							names={names}
						/>
						{isActive && <RunsProgress report={report} />}
					</>
				)}
			</ReportGate>
			{contenders.length > 0 && <ContenderKey identities={identities} />}
			<ResultTabs
				view={view}
				onViewChange={(nextView) => updateSearch({ view: nextView })}
				aside={
					contenders.length > 1 &&
					TIE_BREAK_VIEWS.has(view) && (
						<TieBreakSwitch
							tieBreak={tieBreak}
							onChange={(tie) => updateSearch({ tie })}
						/>
					)
				}
			>
				{view === "overview" && (
					<OverviewView
						experiment={experiment}
						reportQuery={reportQuery}
						tieBreak={tieBreak}
						rule={rule}
						names={names}
						identities={identities}
						search={search}
						onSearch={updateSearch}
						onExplain={openExplainer}
					/>
				)}
				{view === "scoreboard" && (
					<ScoreboardView
						experiment={experiment}
						names={names}
						identities={identities}
						onExplain={openExplainer}
					/>
				)}
				{view === "latency" && (
					<LatencyView experiment={experiment} names={names} />
				)}
				{view === "categories" && (
					<CategoriesView
						experiment={experiment}
						reportQuery={reportQuery}
						names={names}
						metric={search.metric}
						onSearch={updateSearch}
						onExplain={openExplainer}
					/>
				)}
				{view === "questions" && (
					<QuestionsView
						experiment={experiment}
						rule={rule}
						names={names}
						filter={search.questions}
						order={search.order}
						comparedQuestionId={search.question}
						auditSearch={{
							questions: search.questions,
							order: search.order,
							fromTestset: search.fromTestset,
							knowledgeBase: search.knowledgeBase,
						}}
						onSearch={updateSearch}
					/>
				)}
				{view === "setup" && (
					<SetupView
						experiment={experiment}
						knowledgeBaseName={
							knowledgeBase
								? displayNameOf(knowledgeBase)
								: experiment.knowledge_base_id
						}
						names={names}
					/>
				)}
				{view === "details" && (
					<ExperimentDetailsView experiment={experiment} rule={rule} />
				)}
			</ResultTabs>
			<RescoreDrawer
				isOpen={
					search.rescore !== undefined &&
					search.question === undefined &&
					search.duel === undefined
				}
				experiment={experiment}
				answerCount={scoredAnswers}
				onClose={() => updateSearch({ rescore: undefined })}
			/>
			<MetricExplainerDrawer
				topic={
					search.explain === undefined ||
					isOtherDrawerOpen ||
					isCustomMetric(search.explain)
						? null
						: explainedTopicOf(search.explain)
				}
				customMetric={explainedCustomMetric}
				onTopicChange={openExplainer}
				onClose={() => updateSearch({ explain: undefined })}
			/>
		</>
	);
}
