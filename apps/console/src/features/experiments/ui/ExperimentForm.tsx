import { useQuery } from "@tanstack/react-query";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { type SyntheticEvent, useRef, useState } from "react";
import type { EvaluatorChoice } from "@/features/evaluators";
import {
	describeKnowledgeBaseChoice,
	displayNameOf,
	NO_INDEX_REASON,
	orderKnowledgeBaseChoices,
	useKnowledgeBases,
	useReadyIndexCounts,
} from "@/features/knowledge-bases";
import { AnswerApproachDrawer } from "@/features/prompts";
import {
	PlanUsageNotice,
	type ProviderSelections,
	useProviders,
	useRoleDefault,
	useSubscriptions,
} from "@/features/providers";
import {
	type EnrichmentTechnique,
	enrichmentCatalogQueryOptions,
	listedStrategyOf,
	modelCallsOf,
	QueryEnrichmentExplainer,
	type StrategyName,
	strategyNamesOf,
	useStrategyDirectory,
	useStrategyParameters,
} from "@/features/strategies";
import {
	testsetCountsByKnowledgeBase,
	useTestsetGenerationModel,
	useTestsets,
} from "@/features/testsets";
import { messageOf } from "@/shared/api/api-error";
import { useViewStart } from "@/shared/hooks/useViewStart";
import { formatInt } from "@/shared/lib/format";
import type { WholeNumberRead } from "@/shared/lib/number-range";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	ChevronDownIcon,
	CpuIcon,
	DatabaseIcon,
	FlaskIcon,
	GaugeIcon,
	InfoIcon,
	LayersIcon,
	ListPlusIcon,
	PlayIcon,
	PlusIcon,
	TagIcon,
	UsersIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Loader } from "@/shared/ui/Loader";
import { Label } from "@/shared/ui/label";
import { Section } from "@/shared/ui/Section";
import { NumberSetting } from "@/shared/ui/SettingRow";
import { StepBar } from "@/shared/ui/StepBar";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { UnsavedWorkAlert } from "@/shared/ui/UnsavedWorkAlert";
import { useSubmitExperiment } from "../api/experiment-mutations";
import { executionDefaultsQueryOptions } from "../api/experiment-queries";
import {
	CALL_ATTEMPTS_LABEL,
	callAttemptsOverride,
	callAttemptsRange,
	readCallAttempts,
} from "../model/call-attempts";
import {
	addedContender,
	answersWithSearchTool,
	type ContenderDraft,
	contenderTitle,
	duplicatedContender,
	movedToFront,
	newContender,
	requestedEnrichment,
	startingContenders,
	toolCallingProblem,
	withAnswerApproach,
	withEnrichment,
	withoutApproach,
	withSavedApproach,
	withStrategy,
} from "../model/contender-draft";
import {
	ENTITY_GRAPH_STRATEGY,
	entityGraphProblem,
	FACT_FILTER_PARAMETER,
} from "../model/entity-graph-choice";
import {
	contenderProblems,
	readExperimentRequest,
} from "../model/experiment-requests";
import type {
	ExperimentDraft,
	ScoringSwitches,
} from "../model/experiment-types";
import { modelSelectionsOf } from "../model/model-selections";
import type { NewExperimentSearch } from "../model/new-experiment-search";
import {
	type ParallelRunsRead,
	parallelRunsOverride,
	parallelRunsRange,
	readParallelRuns,
} from "../model/parallel-runs";
import {
	canTurnOnTechnique,
	searchQueryLimit,
	withTechnique,
} from "../model/query-enrichment-draft";
import {
	describeModelCalls,
	describeRunPlan,
	describeScoringCalls,
	enrichmentCallsPerQuestion,
	extraFactFilterCalls,
	modelCallEstimate,
	runCountOf,
	scoringCallsPerAnswer,
} from "../model/run-plan";
import { missingRunReasons, missingSetupReasons } from "../model/run-readiness";
import { isScoringChanged, SCORE_EVERYTHING } from "../model/scoring-switches";
import { ContenderRow } from "./ContenderRow";
import { ExperimentSetupSummary } from "./ExperimentSetupSummary";
import { PARALLEL_RUNS_LOOP } from "./metric-loops";
import { ScoringFields } from "./ScoringFields";
import { SweepBuilder } from "./SweepBuilder";
import { TableToolNotice } from "./TableToolNotice";
import { useContenderIndexes } from "./useContenderIndexes";
import { useModelsWithoutTools } from "./useModelsWithoutTools";

const EXPERIMENT_NAME_MAXIMUM_LENGTH = 120;
const MAXIMUM_CONTENDERS = 12;
// No shared selection: the backend runs every role a contender leaves open with its Models default.
const SHARED_ROLE_DEFAULTS: ProviderSelections = {};

type FormStep = "setup" | "contenders";

/** The technique the explainer shows, and the row that opened it (null from the section heading). */
interface ExplainedTechnique {
	technique: EnrichmentTechnique;
	contenderPosition: number | null;
}

const STEP_NUMBERS: Record<FormStep, number> = { setup: 1, contenders: 2 };
const STEP_COUNT = 2;

export function ExperimentForm({ prefill }: { prefill: NewExperimentSearch }) {
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const { catalogQuery, unavailableStrategies, overrides } =
		useStrategyParameters();
	const catalogs = catalogQuery.data ?? [];
	const directory = useStrategyDirectory();
	const providers = useProviders();
	// The shared models are the role defaults of the Models screen; a contender may pick its own.
	const sharedEmbedding = useRoleDefault("embedding");
	const sharedLanguageSelection = useRoleDefault("llm");
	const ownEnrichmentSelection = useRoleDefault("enrichment_llm");
	const sharedEnrichmentSelection =
		ownEnrichmentSelection ?? sharedLanguageSelection;
	const sharedLanguageModel = sharedLanguageSelection?.model ?? null;
	const sharedEnrichmentModel = sharedEnrichmentSelection?.model ?? null;
	const enrichmentCatalog =
		useQuery(enrichmentCatalogQueryOptions()).data ?? [];
	const correctnessJudge = useRoleDefault("decision");
	const sharedRoutingModel = useRoleDefault("routing_decision");
	const sharedRerankDecisionModel = useRoleDefault("rerank_decision");
	const sharedDecisionModels = {
		routingModel: (sharedRoutingModel ?? correctnessJudge)?.model ?? null,
		rerankDecisionModel:
			(sharedRerankDecisionModel ?? correctnessJudge)?.model ?? null,
	};
	const submitExperiment = useSubmitExperiment();
	const knowledgeBaseChoices = orderKnowledgeBaseChoices(
		knowledgeBases.data ?? [],
	);
	const ingestedKnowledgeBases = knowledgeBaseChoices.filter(
		(knowledgeBase) => knowledgeBase.ingested,
	);
	const readyIndexCounts = useReadyIndexCounts(
		ingestedKnowledgeBases.map((knowledgeBase) => knowledgeBase.id),
	);
	const allTestsets = useTestsets();
	const testsetCounts = allTestsets.data
		? testsetCountsByKnowledgeBase(allTestsets.data)
		: null;
	const [step, setStep] = useState<FormStep>("setup");
	// Moving between steps puts focus on the new step title, so a screen reader announces it.
	const hasMovedStep = useRef(false);
	const goToStep = (next: FormStep) => {
		hasMovedStep.current = true;
		setStep(next);
	};
	useViewStart(step);
	const focusStepTitle = (heading: HTMLHeadingElement | null) => {
		if (heading && hasMovedStep.current) {
			hasMovedStep.current = false;
			heading.focus({ preventScroll: true });
		}
	};
	const [name, setName] = useState("");
	const [chosenKnowledgeBaseId, setChosenKnowledgeBaseId] = useState<
		string | null
	>(prefill.knowledgeBaseId ?? null);
	const knowledgeBaseId =
		ingestedKnowledgeBases.find(
			(knowledgeBase) => knowledgeBase.id === chosenKnowledgeBaseId,
		)?.id ??
		ingestedKnowledgeBases[0]?.id ??
		null;
	const testsets = useTestsets(knowledgeBaseId);
	const assignedTestsets = (knowledgeBaseId && testsets.data) || [];
	const [chosenTestsetId, setChosenTestsetId] = useState<string | null>(
		prefill.testsetId ?? null,
	);
	const runnableTestsets = assignedTestsets.filter(
		(testset) => testset.case_count > 0,
	);
	const isChosenTestsetRunnable = runnableTestsets.some(
		(testset) => testset.testset_id === chosenTestsetId,
	);
	const testsetId = isChosenTestsetRunnable
		? chosenTestsetId
		: (runnableTestsets[0]?.testset_id ?? null);
	const caseCount =
		assignedTestsets.find((testset) => testset.testset_id === testsetId)
			?.case_count ?? 0;
	const generationModel = useTestsetGenerationModel(testsetId);
	const [scoring, setScoring] = useState<ScoringSwitches>(SCORE_EVERYTHING);
	const isJudged = correctnessJudge !== null && scoring.judge;
	const isJudgedByItsWriter =
		isJudged &&
		generationModel !== null &&
		generationModel === correctnessJudge?.model;

	const catalogOf = (strategy: StrategyName) =>
		catalogs.find((catalog) => catalog.strategy === strategy);
	const contenderFor = (
		existing: readonly ContenderDraft[],
		strategy: StrategyName,
	) =>
		newContender(existing, strategy, catalogOf(strategy), overrides[strategy]);
	const contenderIndexes = useContenderIndexes(
		knowledgeBaseId,
		sharedEmbedding,
		providers,
	);
	const defaultIndex =
		contenderIndexes.choices.find((choice) => choice.isDefault) ?? null;
	const entityGraphProblemOf = (contender: ContenderDraft) =>
		contenderIndexes.isLoaded
			? entityGraphProblem(
					contender.strategy,
					contenderIndexes.currentOf(contender),
				)
			: null;
	const [editedContenders, setEditedContenders] = useState<
		ContenderDraft[] | null
	>(null);
	// The rows start once the catalog is known, so each one opens with its saved values.
	const contenders =
		editedContenders ??
		(catalogQuery.isSuccess
			? startingContenders(
					prefill.strategy
						? (listedStrategyOf(directory, prefill.strategy) ?? null)
						: null,
					(strategy) =>
						!unavailableStrategies.has(strategy) &&
						!(defaultIndex && entityGraphProblem(strategy, defaultIndex)),
					strategyNamesOf(directory),
					contenderFor,
				)
			: []);
	const changeContenders = (
		change: (current: ContenderDraft[]) => ContenderDraft[],
	) => setEditedContenders(change(contenders));
	// One contender is open at a time, so the rows read as a list of differences.
	const [openContenderId, setOpenContenderId] = useState<
		string | null | undefined
	>(undefined);
	const expandedContenderId =
		openContenderId === undefined
			? (contenders[0]?.contenderId ?? null)
			: openContenderId;
	const addContenders = (added: ContenderDraft[]) => {
		changeContenders((current) => [...current, ...added]);
		setOpenContenderId(added[0]?.contenderId ?? null);
	};
	// The architecture that queries tables, found by its tool and not by its name.
	const tableCatalog = catalogs.find((catalog) =>
		catalog.agent_tools?.some((tool) => tool.need === "tables"),
	);
	const canSuggestTableTool =
		tableCatalog !== undefined &&
		!unavailableStrategies.has(tableCatalog.strategy) &&
		contenders.length < MAXIMUM_CONTENDERS &&
		contenders.every(
			(contender) => contender.strategy !== tableCatalog.strategy,
		);
	const replaceAt = (position: number, contender: ContenderDraft) =>
		changeContenders((current) =>
			current.map((item, index) => (index === position ? contender : item)),
		);
	// The contender whose approach the drawer manages; null is closed.
	const [approachContenderId, setApproachContenderId] = useState<string | null>(
		null,
	);
	const approachContender = contenders.find(
		(contender) => contender.contenderId === approachContenderId,
	);
	const [explained, setExplained] = useState<ExplainedTechnique | null>(null);
	const explainedContender =
		explained?.contenderPosition != null
			? contenders[explained.contenderPosition]
			: undefined;
	const canTurnOnExplained =
		explained !== null &&
		explainedContender !== undefined &&
		canTurnOnTechnique(
			explainedContender.enrichment,
			explained.technique,
			catalogOf(explainedContender.strategy)?.enrichment_techniques ?? [],
			enrichmentCatalog.find((entry) => entry.technique === explained.technique)
				?.available ?? false,
		);
	const turnOnExplained = (technique: EnrichmentTechnique) => {
		if (explained?.contenderPosition == null || !explainedContender) return;
		replaceAt(
			explained.contenderPosition,
			withEnrichment(
				explainedContender,
				withTechnique(explainedContender.enrichment, technique, true),
			),
		);
		setExplained(null);
	};

	const executionDefaults = useQuery(executionDefaultsQueryOptions());
	const [parallelRunsText, setParallelRunsText] = useState<string | null>(null);
	const loadedExecutionDefaults = executionDefaults.isSuccess
		? executionDefaults.data
		: null;
	const defaultParallelRunsText = loadedExecutionDefaults
		? String(loadedExecutionDefaults.max_concurrent_runs)
		: "";
	const parallelRunsDraft = parallelRunsText ?? defaultParallelRunsText;
	const parallelRuns: ParallelRunsRead | null = loadedExecutionDefaults
		? readParallelRuns(parallelRunsDraft, loadedExecutionDefaults)
		: null;
	const [callAttemptsText, setCallAttemptsText] = useState<string | null>(null);
	const [evaluators, setEvaluators] = useState<EvaluatorChoice[]>([]);
	const defaultCallAttemptsText = loadedExecutionDefaults
		? String(loadedExecutionDefaults.provider_max_attempts)
		: "";
	const callAttemptsDraft = callAttemptsText ?? defaultCallAttemptsText;
	const callAttempts: WholeNumberRead | null = loadedExecutionDefaults
		? readCallAttempts(callAttemptsDraft, loadedExecutionDefaults)
		: null;
	const callAttemptsProblem =
		callAttempts && !callAttempts.ok ? callAttempts.message : null;

	const draft: ExperimentDraft = {
		name,
		knowledgeBaseId,
		testsetId,
		contenders,
		unavailableStrategies,
		providers: SHARED_ROLE_DEFAULTS,
		maxConcurrentRuns:
			loadedExecutionDefaults && parallelRuns?.ok
				? parallelRunsOverride(parallelRuns.value, loadedExecutionDefaults)
				: null,
		providerMaxAttempts:
			loadedExecutionDefaults && callAttempts?.ok
				? callAttemptsOverride(callAttempts.value, loadedExecutionDefaults)
				: null,
		evaluators,
		scoring,
	};
	const modelsWithoutTools = useModelsWithoutTools(contenders);
	const runPlan = { caseCount, contenderCount: contenders.length };
	const callEstimate = modelCallEstimate(
		caseCount,
		contenders.flatMap((contender) => {
			const catalog = catalogOf(contender.strategy);
			if (!catalog) return [];
			const values = Object.fromEntries(
				catalog.parameters.map((spec) => [
					spec.name,
					contender.parameters[spec.name] ?? spec.default,
				]),
			);
			const plan = modelCallsOf(catalog, values);
			return [
				{
					callsPerQuestion:
						plan.total +
						enrichmentCallsPerQuestion(
							Object.keys(contender.enrichment).length,
							answersWithSearchTool(contender),
						) +
						extraFactFilterCalls(
							contender.strategy === ENTITY_GRAPH_STRATEGY &&
								values[FACT_FILTER_PARAMETER] === true,
							searchQueryLimit(
								requestedEnrichment(contender),
								enrichmentCatalog,
							),
						),
					isUpperBound: plan.isUpperBound,
				},
			];
		}),
		scoringCallsPerAnswer(isJudged, evaluators.length),
	);
	const setupReasons = missingSetupReasons({
		name,
		knowledgeBaseId,
		testsetId,
		parallelRunsProblem:
			parallelRuns && !parallelRuns.ok ? parallelRuns.message : null,
		callAttemptsProblem,
	});
	const missingReasons = missingRunReasons({
		name,
		knowledgeBaseId,
		testsetId,
		contenderCount: contenders.length,
		missingModel: null,
		contenderProblems: contenderProblems(
			draft,
			catalogs,
			modelsWithoutTools,
			entityGraphProblemOf,
		),
		parallelRunsProblem:
			parallelRuns && !parallelRuns.ok ? parallelRuns.message : null,
		callAttemptsProblem,
	});
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	// The draft is not saved, so leaving it asks first; starting the experiment leaves freely.
	const hasStarted = useRef(false);
	const hasDraft =
		name.trim() !== "" ||
		editedContenders !== null ||
		evaluators.length > 0 ||
		isScoringChanged(scoring, SCORE_EVERYTHING) ||
		step === "contenders";
	const leaveBlocker = useBlocker({
		shouldBlockFn: () => hasDraft && !hasStarted.current,
		enableBeforeUnload: () => hasDraft && !hasStarted.current,
		withResolver: true,
	});

	const chooseKnowledgeBase = (nextKnowledgeBaseId: string) => {
		setChosenKnowledgeBaseId(nextKnowledgeBaseId);
		setChosenTestsetId(null);
	};

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (step === "setup") {
			if (setupReasons.length === 0) goToStep("contenders");
			return;
		}
		const requestRead = readExperimentRequest(
			draft,
			catalogs,
			modelsWithoutTools,
			entityGraphProblemOf,
		);
		if (!requestRead.ok) {
			setFailureMessage(requestRead.message);
			return;
		}
		setFailureMessage(null);
		try {
			const experimentSubmission = await submitExperiment.mutateAsync(
				requestRead.request,
			);
			hasStarted.current = true;
			await navigate({
				to: "/experiments/$experimentId",
				params: { experimentId: experimentSubmission.experiment_id },
				search: {},
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not start the experiment."));
		}
	};

	const modelSelections = [
		...contenders.flatMap((contender) =>
			modelSelectionsOf(contender, {
				language: sharedLanguageSelection,
				enrichment: sharedEnrichmentSelection,
				embedding: sharedEmbedding,
				routing: sharedRoutingModel ?? correctnessJudge,
				rerankDecision: sharedRerankDecisionModel ?? correctnessJudge,
			}),
		),
		isJudged || evaluators.length > 0 ? correctnessJudge : null,
	];
	const usesPlan = useSubscriptions(modelSelections).length > 0;
	const isSubmitting = submitExperiment.isPending;
	const canAddContender = contenders.length < MAXIMUM_CONTENDERS;
	return (
		<>
			<form
				className="record-form experiment-form"
				noValidate
				aria-labelledby="experiment-form-title"
				onSubmit={(event) => void submit(event)}
			>
				<StepBar
					heading={
						<div className="form-step-heading">
							<span className="form-step-number">
								Step {STEP_NUMBERS[step]} of {STEP_COUNT}
							</span>
							<h2
								className="panel-title"
								id="experiment-form-title"
								key={step}
								ref={focusStepTitle}
								tabIndex={-1}
							>
								<FlaskIcon className="title-icon" aria-hidden="true" />
								{step === "setup" ? (
									"Name, knowledge base and test set"
								) : (
									<span aria-live="polite">{describeRunPlan(runPlan)}</span>
								)}
							</h2>
							{step === "contenders" && (
								<span className="form-step-note" aria-live="polite">
									<CpuIcon size={14} aria-hidden="true" />
									{describeModelCalls(callEstimate)}
									{describeScoringCalls(isJudged, evaluators.length)}.{" "}
									{usesPlan
										? "The calls outside your subscriptions are paid."
										: "Each one is paid at the price of its model."}
								</span>
							)}
						</div>
					}
					actions={
						step === "setup" ? (
							<>
								{setupReasons.length > 0 && (
									<ul className="run-blockers" aria-label="Before you continue">
										{setupReasons.map((reason) => (
											<li key={reason}>{reason}</li>
										))}
									</ul>
								)}
								<Button asChild variant="quiet">
									<Link to="/experiments">Cancel</Link>
								</Button>
								{/* A submit button too: React reuses this element as Start experiment, so a
							    type="button" with onClick would turn into a submit inside the same click. */}
								<Button
									type="submit"
									variant="primary"
									disabled={setupReasons.length > 0}
								>
									Continue to contenders
									<ArrowRightIcon size={14} aria-hidden="true" />
								</Button>
							</>
						) : (
							<>
								{missingReasons.length > 0 && (
									<ul
										className="run-blockers"
										aria-label="Before you can start"
									>
										{missingReasons.map((reason) => (
											<li key={reason}>{reason}</li>
										))}
									</ul>
								)}
								<Button
									type="button"
									variant="quiet"
									onClick={() => goToStep("setup")}
								>
									<ArrowLeftIcon size={14} aria-hidden="true" />
									Back
								</Button>
								<Button
									type="submit"
									variant="primary"
									disabled={
										isSubmitting ||
										runCountOf(runPlan) === 0 ||
										missingReasons.length > 0
									}
									aria-busy={isSubmitting || undefined}
								>
									<PlayIcon size={14} aria-hidden="true" />
									{isSubmitting ? "Starting experiment" : "Start experiment"}
								</Button>
							</>
						)
					}
				/>
				{failureMessage && <Alert>{failureMessage}</Alert>}
				{step === "contenders" && (
					<PlanUsageNotice selections={modelSelections} />
				)}
				{leaveBlocker.status === "blocked" && (
					<UnsavedWorkAlert
						onStay={() => leaveBlocker.reset()}
						onLeave={() => leaveBlocker.proceed()}
					>
						This new experiment is not saved. Leave and lose its settings?
					</UnsavedWorkAlert>
				)}
				<div className="section-stack">
					{step === "setup" && (
						<div className="experiment-setup-layout">
							<div className="experiment-setup">
								<div className="field experiment-setup-wide">
									<Label htmlFor="experiment-name" icon={TagIcon}>
										Experiment name
									</Label>
									<Input
										id="experiment-name"
										value={name}
										maxLength={EXPERIMENT_NAME_MAXIMUM_LENGTH}
										required
										placeholder="For example, passages per answer on Hybrid BM25"
										aria-describedby="experiment-name-hint"
										onChange={(event) => setName(event.target.value)}
									/>
									<p className="hint" id="experiment-name-hint">
										Names this experiment in the Experiments list and when you
										compare it with another one.
									</p>
								</div>
								<div className="field">
									<Label htmlFor="experiment-knowledge-base" icon={LayersIcon}>
										Knowledge base
									</Label>
									{knowledgeBases.isSuccess && (
										<Select
											value={knowledgeBaseId ?? ""}
											onValueChange={chooseKnowledgeBase}
										>
											<SelectTrigger id="experiment-knowledge-base">
												<SelectValue placeholder="No knowledge base has an index yet" />
											</SelectTrigger>
											<SelectContent>
												{knowledgeBaseChoices.map((knowledgeBase) => (
													<SelectItem
														key={knowledgeBase.id}
														value={knowledgeBase.id}
														disabled={!knowledgeBase.ingested}
														description={
															<>
																<span>
																	{describeKnowledgeBaseChoice(knowledgeBase, {
																		indexes: readyIndexCounts.get(
																			knowledgeBase.id,
																		),
																		testsets: testsetCounts
																			? (testsetCounts.get(knowledgeBase.id) ??
																				0)
																			: undefined,
																	})}
																</span>
																{!knowledgeBase.ingested && (
																	<span className="menu-item-reason">
																		<InfoIcon aria-hidden="true" />
																		{NO_INDEX_REASON}
																	</span>
																)}
															</>
														}
													>
														{displayNameOf(knowledgeBase)}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									)}
									{knowledgeBases.isPending && (
										<Loader
											size="inline"
											motion="trace"
											label="Loading knowledge bases"
										/>
									)}
									{knowledgeBases.isError && (
										<Alert>
											{messageOf(
												knowledgeBases.error,
												"Could not load knowledge bases.",
											)}
										</Alert>
									)}
									{knowledgeBases.isSuccess &&
										ingestedKnowledgeBases.length <
											knowledgeBases.data.length && (
											<p className="hint">
												Knowledge bases without an index cannot run yet.{" "}
												<Link to="/knowledge-bases">
													Build an index
													<ArrowRightIcon size={12} aria-hidden="true" />
												</Link>
											</p>
										)}
								</div>
								<div className="field">
									<Label htmlFor="experiment-testset" icon={DatabaseIcon}>
										Test set
									</Label>
									{!knowledgeBaseId && (
										<p className="hint">Choose a knowledge base first.</p>
									)}
									{knowledgeBaseId && testsets.isPending && (
										<Loader
											size="inline"
											motion="trace"
											label="Loading testsets"
										/>
									)}
									{testsets.isError && (
										<Alert>
											{messageOf(testsets.error, "Could not load test sets.")}
										</Alert>
									)}
									{knowledgeBaseId &&
										testsets.isSuccess &&
										assignedTestsets.length === 0 && (
											<p className="hint">
												No test set is assigned to this knowledge base.{" "}
												<Link to="/testsets/new" search={{ knowledgeBaseId }}>
													Create a test set for it
													<ArrowRightIcon size={12} aria-hidden="true" />
												</Link>
											</p>
										)}
									{assignedTestsets.length > 0 && (
										<Select
											value={testsetId ?? ""}
											onValueChange={setChosenTestsetId}
										>
											<SelectTrigger id="experiment-testset">
												<SelectValue placeholder="Pick a test set" />
											</SelectTrigger>
											<SelectContent>
												{assignedTestsets.map((testset) => (
													<SelectItem
														key={testset.testset_id}
														value={testset.testset_id}
														disabled={testset.case_count === 0}
													>
														{testset.name} · {formatInt(testset.case_count)}{" "}
														cases
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									)}
									{isJudgedByItsWriter && (
										<p className="hint">
											This test set was written by the same model that judges
											answers; scores may favour it.
										</p>
									)}
								</div>
								<fieldset className="field experiment-setup-wide">
									<legend className="field-label">
										<GaugeIcon
											className="field-label-icon"
											aria-hidden="true"
										/>
										What to score
									</legend>
									<ScoringFields
										scoring={scoring}
										evaluators={evaluators}
										hasDecisionModel={correctnessJudge !== null}
										onScoringChange={setScoring}
										onEvaluatorsChange={setEvaluators}
									/>
								</fieldset>
								{loadedExecutionDefaults && parallelRuns && callAttempts && (
									<Collapsible className="experiment-setup-wide">
										<CollapsibleTrigger>
											Advanced: parallel runs and retries
										</CollapsibleTrigger>
										<CollapsibleContent>
											<NumberSetting
												id="experiment-parallel-runs"
												title="Parallel runs"
												loop={PARALLEL_RUNS_LOOP}
												hint="Runs that execute at the same time. Lower it if a provider rate-limits your key."
												recommendation={`From 1 to ${loadedExecutionDefaults.maximum_concurrent_runs}`}
												defaultText={defaultParallelRunsText}
												draft={parallelRunsDraft}
												value={
													parallelRuns.ok
														? parallelRuns.value
														: loadedExecutionDefaults.max_concurrent_runs
												}
												defaultValue={
													loadedExecutionDefaults.max_concurrent_runs
												}
												range={parallelRunsRange(loadedExecutionDefaults)}
												invalid={!parallelRuns.ok}
												error={
													parallelRuns.ok ? undefined : parallelRuns.message
												}
												isChanged={
													parallelRunsText !== null &&
													parallelRunsText !== defaultParallelRunsText
												}
												onDraftChange={setParallelRunsText}
												onRestore={() => setParallelRunsText(null)}
											/>
											<NumberSetting
												id="experiment-call-attempts"
												title={CALL_ATTEMPTS_LABEL}
												hint="1 means no retry. Rate limits wait up to 30 s between attempts."
												recommendation={`From ${callAttemptsRange(loadedExecutionDefaults).minimum} to ${loadedExecutionDefaults.maximum_provider_max_attempts}. Default from Models.`}
												defaultText={defaultCallAttemptsText}
												draft={callAttemptsDraft}
												value={
													callAttempts.ok
														? callAttempts.value
														: loadedExecutionDefaults.provider_max_attempts
												}
												defaultValue={
													loadedExecutionDefaults.provider_max_attempts
												}
												range={callAttemptsRange(loadedExecutionDefaults)}
												invalid={!callAttempts.ok}
												error={
													callAttempts.ok ? undefined : callAttempts.message
												}
												isChanged={
													callAttemptsText !== null &&
													callAttemptsText !== defaultCallAttemptsText
												}
												onDraftChange={setCallAttemptsText}
												onRestore={() => setCallAttemptsText(null)}
											/>
										</CollapsibleContent>
									</Collapsible>
								)}
							</div>
							<ExperimentSetupSummary
								knowledgeBaseId={knowledgeBaseId}
								testsetId={testsetId}
								caseCount={caseCount}
								judgeModel={isJudged ? correctnessJudge.model : null}
								parallelRuns={parallelRuns?.ok ? parallelRuns.value : null}
							/>
						</div>
					)}
					{step === "contenders" && (
						<Section
							icon={UsersIcon}
							title="Contenders"
							titleId="experiment-contenders-title"
							aside={
								<span className="contenders-aside">
									<Button
										type="button"
										variant="text"
										onClick={() =>
											setExplained({
												technique: "routing",
												contenderPosition: null,
											})
										}
									>
										<PlayIcon size={14} aria-hidden="true" />
										How query enrichment works
									</Button>
									<span className="mc-sub mc-mono">
										{formatInt(contenders.length)} of up to {MAXIMUM_CONTENDERS}
									</span>
								</span>
							}
						>
							<p className="hint contender-legend">
								Each row is one configuration. Open a row to change its
								settings; a violet mark shows a value changed from the default.
								New contenders start from the values saved on the Architectures
								screen. The first contender is the baseline the others compare
								against.
							</p>
							{catalogQuery.isPending && (
								<Loader label="Loading architectures" />
							)}
							{catalogQuery.isError && (
								<Alert>
									{messageOf(
										catalogQuery.error,
										"Could not load the architecture settings.",
									)}
								</Alert>
							)}
							{canSuggestTableTool && knowledgeBaseId && (
								<TableToolNotice
									knowledgeBaseId={knowledgeBaseId}
									strategyLabel={tableCatalog.label}
									onAdd={() =>
										addContenders([
											contenderFor(contenders, tableCatalog.strategy),
										])
									}
								/>
							)}
							{contenders.length > 0 && (
								<ol className="contender-list" aria-label="Contenders">
									{contenders.map((contender, position) => (
										<ContenderRow
											key={contender.contenderId}
											position={position}
											contender={contender}
											catalog={catalogOf(contender.strategy)}
											directory={directory}
											unavailableStrategies={unavailableStrategies}
											knowledgeBaseId={knowledgeBaseId}
											sharedEmbedding={sharedEmbedding}
											sharedLanguageModel={sharedLanguageModel}
											sharedEnrichmentModel={sharedEnrichmentModel}
											sharedDecisionModels={sharedDecisionModels}
											enrichmentCatalog={enrichmentCatalog}
											providers={providers}
											canRemove={contenders.length > 1}
											isExpanded={expandedContenderId === contender.contenderId}
											onToggle={() =>
												setOpenContenderId(
													expandedContenderId === contender.contenderId
														? null
														: contender.contenderId,
												)
											}
											onMakeBaseline={() =>
												changeContenders((current) =>
													movedToFront(current, position),
												)
											}
											onChange={(next) => replaceAt(position, next)}
											toolCallingProblem={toolCallingProblem(
												contender,
												modelsWithoutTools,
											)}
											onStrategyChange={(strategy) =>
												replaceAt(
													position,
													withStrategy(
														contender,
														strategy,
														catalogOf(strategy),
														overrides[strategy],
													),
												)
											}
											onDuplicate={() => {
												const copy = duplicatedContender(contenders, contender);
												changeContenders((current) => [
													...current.slice(0, position + 1),
													copy,
													...current.slice(position + 1),
												]);
												setOpenContenderId(copy.contenderId);
											}}
											onRemove={() =>
												changeContenders((current) =>
													current.filter((_, index) => index !== position),
												)
											}
											onExplainEnrichment={(technique) =>
												setExplained({ technique, contenderPosition: position })
											}
											onManageApproaches={() =>
												setApproachContenderId(contender.contenderId)
											}
										/>
									))}
								</ol>
							)}
							{catalogQuery.isSuccess && contenders.length > 0 && (
								<div className="contender-add">
									{canAddContender ? (
										<Button
											type="button"
											variant="text"
											onClick={() => {
												const last = contenders[contenders.length - 1];
												if (last)
													addContenders([
														addedContender(
															contenders,
															last,
															catalogOf(last.strategy),
															overrides[last.strategy],
														),
													]);
											}}
										>
											<PlusIcon size={14} aria-hidden="true" />
											Add contender
										</Button>
									) : (
										<span className="hint">
											An experiment holds up to {MAXIMUM_CONTENDERS} contenders.
										</span>
									)}
									{canAddContender && (
										<Collapsible className="sweep">
											<CollapsibleTrigger>
												<ListPlusIcon size={14} aria-hidden="true" />
												Add a sweep: one setting, several values
												<ChevronDownIcon size={14} aria-hidden="true" />
											</CollapsibleTrigger>
											<CollapsibleContent>
												<SweepBuilder
													contenders={contenders}
													catalogOf={(contender) =>
														catalogOf(contender.strategy)
													}
													roomLeft={MAXIMUM_CONTENDERS - contenders.length}
													onAdd={addContenders}
												/>
											</CollapsibleContent>
										</Collapsible>
									)}
								</div>
							)}
						</Section>
					)}
				</div>
				<QueryEnrichmentExplainer
					technique={explained?.technique ?? null}
					turnOnLabel={
						canTurnOnExplained && explainedContender
							? `Turn on for ${contenderTitle(explainedContender, catalogOf(explainedContender.strategy))}`
							: null
					}
					onTechniqueChange={(technique) =>
						setExplained((current) => current && { ...current, technique })
					}
					onTurnOn={turnOnExplained}
					onClose={() => setExplained(null)}
				/>
			</form>
			<AnswerApproachDrawer
				contenderTitle={
					approachContender
						? contenderTitle(
								approachContender,
								catalogOf(approachContender.strategy),
							)
						: null
				}
				onUse={(approach) =>
					changeContenders((current) =>
						current.map((contender) =>
							contender.contenderId === approachContenderId
								? withAnswerApproach(contender, approach)
								: contender,
						),
					)
				}
				onSaved={(approach) =>
					changeContenders((current) =>
						current.map((contender) => withSavedApproach(contender, approach)),
					)
				}
				onDeleted={(promptId) =>
					changeContenders((current) =>
						current.map((contender) => withoutApproach(contender, promptId)),
					)
				}
				onClose={() => setApproachContenderId(null)}
			/>
		</>
	);
}
