import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import { useStrategyDirectory } from "@/features/strategies";
import { useTestsets } from "@/features/testsets";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatDate, formatDateTime, formatInt } from "@/shared/lib/format";
import { PERCENT_MAX } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	FlaskIcon,
	PlayIcon,
	RefreshIcon,
	RotateCcwIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { PanelGrid } from "@/shared/ui/Panel";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	useCancelExperiment,
	useResumeExperiment,
} from "../api/experiment-mutations";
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
import { estimatedContendersOf } from "../model/estimated-cost";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
import {
	EXPERIMENT_STATUS_PILLS,
	isExperimentActive,
	isRescoreCancelled,
} from "../model/experiment-status";
import type {
	Experiment,
	ExperimentReport,
	TieBreak,
} from "../model/experiment-types";
import { failedRunsOf } from "../model/failed-runs";
import { explainedTopicOf } from "../model/metric-explainers";
import { missingAnswersOf } from "../model/missing-answers";
import { DEFAULT_RESULT_VIEW } from "../model/result-views";
import { scoringRuleOf } from "../model/run-quality";
import { isFirstRun } from "../model/run-wall";
import { DEFAULT_TIE_BREAK } from "../model/tie-break";
import { CategoriesView } from "./CategoriesView";
import { CompareAnswersDrawer } from "./CompareAnswersDrawer";
import { CompareWithPicker } from "./CompareWithPicker";
import { ContenderKey } from "./ContenderKey";
import { ExperimentDetailsView } from "./ExperimentDetailsView";
import { ExperimentFailureAlert } from "./FailedRunsAlert";
import { HeadToHeadView } from "./HeadToHeadView";
import { LatencyView } from "./LatencyView";
import { LiveRunTiles, LiveRunView } from "./LiveRun";
import { MetricExplainerDrawer } from "./MetricExplainerDrawer";
import { OVERVIEW_TITLE_ID, OverviewView } from "./OverviewView";
import { PriceOfQualityPanel } from "./PriceOfQualityPanel";
import { QuestionsView } from "./QuestionsView";
import { ReportGate } from "./ReportGate";
import { RescoreDrawer } from "./RescoreDrawer";
import { ResultTabs } from "./ResultTabs";
import { ScoreboardView } from "./ScoreboardView";
import { SetupView } from "./SetupView";
import { StoppedExperimentNotice } from "./StoppedExperimentNotice";
import { useContenderIdentities } from "./useContenderIdentities";

const CANCELLED_STATUS = "cancelled";

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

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
	const resumeExperiment = useResumeExperiment(experimentId);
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
	// The wall stays when the run ends in front of the user, until they open the result.
	const [hasWatchedRun, setHasWatchedRun] = useState(false);
	const isRunningNow =
		experimentQuery.data !== undefined && isFirstRun(experimentQuery.data);
	useEffect(() => {
		if (isRunningNow) setHasWatchedRun(true);
	}, [isRunningNow]);
	const updateSearch = (next: Partial<ExperimentDetailSearch>) =>
		void navigate({
			to: "/experiments/$experimentId",
			params: { experimentId },
			search: { ...search, ...next },
			replace: true,
			// A tab, a filter or a drawer of the same screen never moves the page.
			resetScroll: false,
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
	const isRunning = isFirstRun(experiment);
	const isWatchingRun = isRunning || (hasWatchedRun && !isActive);
	const isCancelledWithoutScores =
		experiment.status === CANCELLED_STATUS &&
		(experiment.scorecards ?? []).length === 0;
	const missingAnswers = isActive ? 0 : missingAnswersOf(experiment);
	const estimatedIds = estimatedContendersOf(experiment);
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
	const knowledgeBaseName = knowledgeBase
		? displayNameOf(knowledgeBase)
		: experiment.knowledge_base_id;
	const facts = [
		knowledgeBaseName ? `Knowledge base: ${knowledgeBaseName}` : null,
		`Test set: ${experiment.testset_name}${isTestsetDeleted ? " (deleted)" : ""}`,
		counted(cases.length, "question", "questions"),
		counted(contenders.length, "contender", "contenders"),
		experiment.created_at ? formatDateTime(experiment.created_at) : null,
		experiment.rescored_at
			? `re-scored ${formatDate(experiment.rescored_at)}`
			: null,
	].filter(Boolean);

	const auditSearch = {
		questions: search.questions,
		order: search.order,
		fromTestset: search.fromTestset,
		knowledgeBase: search.knowledgeBase,
	};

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
						{missingAnswers > 0 && (
							<ConfirmButton
								label="Resume"
								confirmLabel={`Run ${counted(missingAnswers, "answer", "answers")}`}
								variant="secondary"
								labelIcon={PlayIcon}
								onConfirm={async () => {
									await resumeExperiment.mutateAsync().catch(() => undefined);
								}}
							/>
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
			{resumeExperiment.isError && !isActive && (
				<Alert>
					<span>
						{messageOf(
							resumeExperiment.error,
							"Could not resume this experiment.",
						)}
					</span>
				</Alert>
			)}
			{!isActive && <RescoreOutcomeAlert experiment={experiment} />}
			{isCancelledWithoutScores && (
				<StoppedExperimentNotice
					experiment={experiment}
					missingAnswers={missingAnswers}
				/>
			)}
			{!isActive && <ExperimentFailureAlert experiment={experiment} />}
			{isRunning && <LiveRunTiles experiment={experiment} rule={rule} />}
			{isActive && !isRunning && (
				<ReportGate query={reportQuery} label="Loading the progress">
					{(report) => <RunsProgress report={report} />}
				</ReportGate>
			)}
			<ResultTabs
				view={view}
				onViewChange={(nextView) => updateSearch({ view: nextView })}
				failureCounts={{
					details: isActive ? 0 : failedRunsOf(experiment.cases).length,
				}}
			>
				{view === "overview" && isWatchingRun && (
					<LiveRunView
						experiment={experiment}
						rule={rule}
						names={names}
						isFinished={!isRunning}
						onCompare={(question) => updateSearch({ question })}
						onOpenResult={() => {
							flushSync(() => setHasWatchedRun(false));
							window.scrollTo({ top: 0, behavior: "instant" });
							document
								.getElementById(OVERVIEW_TITLE_ID)
								?.focus({ preventScroll: true });
						}}
					/>
				)}
				{view === "overview" && !isWatchingRun && (
					<OverviewView
						reportQuery={reportQuery}
						estimatedIds={estimatedIds}
						names={names}
						onSearch={updateSearch}
						onExplain={openExplainer}
					/>
				)}
				{view === "scoreboard" && (
					<div className="result-stack">
						<ScoreboardView
							experiment={experiment}
							names={names}
							identities={identities}
							onExplain={openExplainer}
						/>
						<ReportGate
							query={reportQuery}
							label="Loading the price of quality"
						>
							{(report) => {
								const axis = search.axis ?? report.default_price_axis;
								return (
									<PanelGrid label="Price of quality">
										<PriceOfQualityPanel
											verdict={report.verdict}
											frontier={report.frontiers[axis]}
											names={names}
											estimatedIds={estimatedIds}
											rule={rule}
											axis={axis}
											onAxisChange={(nextAxis) =>
												updateSearch({ axis: nextAxis })
											}
										/>
									</PanelGrid>
								);
							}}
						</ReportGate>
					</div>
				)}
				{view === "head_to_head" && (
					<HeadToHeadView
						experiment={experiment}
						reportQuery={reportQuery}
						tieBreak={tieBreak}
						rule={rule}
						names={names}
						search={search}
						onSearch={updateSearch}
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
						tieBreak={tieBreak}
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
						auditSearch={auditSearch}
						onSearch={updateSearch}
					/>
				)}
				{view === "setup" && (
					<div className="result-stack">
						{contenders.length > 0 && <ContenderKey identities={identities} />}
						<SetupView
							experiment={experiment}
							knowledgeBaseName={
								knowledgeBase
									? displayNameOf(knowledgeBase)
									: experiment.knowledge_base_id
							}
							names={names}
						/>
					</div>
				)}
				{view === "details" && (
					<ExperimentDetailsView
						experiment={experiment}
						rule={rule}
						names={names}
					/>
				)}
			</ResultTabs>
			<CompareAnswersDrawer
				experimentId={experimentId}
				auditSearch={auditSearch}
				caseResult={
					cases.find(
						(caseResult) => caseResult.case.case_id === search.question,
					) ?? null
				}
				contenders={contenders}
				baselineContenderId={
					experiment.baseline_contender_id ??
					contenders[0]?.contender_id ??
					null
				}
				names={names}
				rule={rule}
				evaluators={evaluators}
				onClose={() => updateSearch({ question: undefined })}
			/>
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
