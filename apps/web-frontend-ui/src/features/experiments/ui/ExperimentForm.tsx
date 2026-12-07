import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
	ArrowRight,
	Database,
	FlaskConical,
	Layers,
	Play,
	Plus,
	Tag,
	Users,
} from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { useDatasetGenerationModel, useDatasets } from "@/features/datasets";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import {
	type ProviderSelections,
	useProviders,
	useRoleDefault,
} from "@/features/providers";
import {
	listedStrategyOf,
	type StrategyName,
	strategyNamesOf,
	useStrategyDirectory,
	useStrategyParameters,
} from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Section } from "@/shared/ui/Section";
import { NumberSetting } from "@/shared/ui/SettingCard";
import { StepBar } from "@/shared/ui/StepBar";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { useSubmitExperiment } from "../api/experiment-mutations";
import { executionDefaultsQueryOptions } from "../api/experiment-queries";
import {
	type ContenderDraft,
	duplicatedContender,
	newContender,
	startingContenders,
	withStrategy,
} from "../model/contender-draft";
import {
	contenderProblems,
	readExperimentRequest,
} from "../model/experiment-requests";
import type { ExperimentDraft } from "../model/experiment-types";
import type { NewExperimentSearch } from "../model/new-experiment-search";
import {
	type ParallelRunsRead,
	parallelRunsOverride,
	parallelRunsRange,
	readParallelRuns,
} from "../model/parallel-runs";
import { describeRunPlan, runCountOf } from "../model/run-plan";
import { missingRunReasons } from "../model/run-readiness";
import { ContenderRow } from "./ContenderRow";

const EXPERIMENT_NAME_MAXIMUM_LENGTH = 120;
const MAXIMUM_CONTENDERS = 12;
// No shared selection: the backend runs every role a contender leaves open with its Models default.
const SHARED_ROLE_DEFAULTS: ProviderSelections = {};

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
	const sharedLanguageModel = useRoleDefault("llm")?.model ?? null;
	const correctnessJudge = useRoleDefault("decision");
	const submitExperiment = useSubmitExperiment();
	const ingestedKnowledgeBases = (knowledgeBases.data ?? []).filter(
		(knowledgeBase) => knowledgeBase.ingested,
	);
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
	const datasets = useDatasets(knowledgeBaseId);
	const assignedDatasets = (knowledgeBaseId && datasets.data) || [];
	const [chosenDatasetId, setChosenDatasetId] = useState<string | null>(
		prefill.datasetId ?? null,
	);
	const runnableDatasets = assignedDatasets.filter(
		(dataset) => dataset.case_count > 0,
	);
	const isChosenDatasetRunnable = runnableDatasets.some(
		(dataset) => dataset.dataset_id === chosenDatasetId,
	);
	const datasetId = isChosenDatasetRunnable
		? chosenDatasetId
		: (runnableDatasets[0]?.dataset_id ?? null);
	const caseCount =
		assignedDatasets.find((dataset) => dataset.dataset_id === datasetId)
			?.case_count ?? 0;
	const generationModel = useDatasetGenerationModel(datasetId);
	const isJudgedByItsWriter =
		generationModel !== null && generationModel === correctnessJudge?.model;

	const catalogOf = (strategy: StrategyName) =>
		catalogs.find((catalog) => catalog.strategy === strategy);
	const contenderFor = (
		existing: readonly ContenderDraft[],
		strategy: StrategyName,
	) =>
		newContender(existing, strategy, catalogOf(strategy), overrides[strategy]);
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
					(strategy) => !unavailableStrategies.has(strategy),
					strategyNamesOf(directory),
					contenderFor,
				)
			: []);
	const changeContenders = (
		change: (current: ContenderDraft[]) => ContenderDraft[],
	) => setEditedContenders(change(contenders));
	const replaceAt = (position: number, contender: ContenderDraft) =>
		changeContenders((current) =>
			current.map((item, index) => (index === position ? contender : item)),
		);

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

	const draft: ExperimentDraft = {
		name,
		knowledgeBaseId,
		datasetId,
		contenders,
		unavailableStrategies,
		providers: SHARED_ROLE_DEFAULTS,
		maxConcurrentRuns:
			loadedExecutionDefaults && parallelRuns?.ok
				? parallelRunsOverride(parallelRuns.value, loadedExecutionDefaults)
				: null,
	};
	const runPlan = { caseCount, contenderCount: contenders.length };
	const missingReasons = missingRunReasons({
		name,
		knowledgeBaseId,
		datasetId,
		contenderCount: contenders.length,
		missingModel: null,
		contenderProblems: contenderProblems(draft, catalogs),
		parallelRunsProblem:
			parallelRuns && !parallelRuns.ok ? parallelRuns.message : null,
	});
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const chooseKnowledgeBase = (nextKnowledgeBaseId: string) => {
		setChosenKnowledgeBaseId(nextKnowledgeBaseId);
		setChosenDatasetId(null);
	};

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const requestRead = readExperimentRequest(draft, catalogs);
		if (!requestRead.ok) {
			setFailureMessage(requestRead.message);
			return;
		}
		setFailureMessage(null);
		try {
			const experimentSubmission = await submitExperiment.mutateAsync(
				requestRead.request,
			);
			await navigate({
				to: "/experiments/$experimentId",
				params: { experimentId: experimentSubmission.experiment_id },
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not start the experiment."));
		}
	};

	const isSubmitting = submitExperiment.isPending;
	const canAddContender = contenders.length < MAXIMUM_CONTENDERS;
	return (
		<form
			className="record-form experiment-form"
			noValidate
			aria-labelledby="experiment-form-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<h2 className="panel-title" id="experiment-form-title">
						<FlaskConical className="title-icon" aria-hidden="true" />
						<span aria-live="polite">{describeRunPlan(runPlan)}</span>
					</h2>
				}
				actions={
					<>
						{missingReasons.length > 0 && (
							<ul className="run-blockers" aria-label="Before you can start">
								{missingReasons.map((reason) => (
									<li key={reason}>{reason}</li>
								))}
							</ul>
						)}
						<Button asChild variant="quiet">
							<Link to="/experiments">Cancel</Link>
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
							<Play size={14} aria-hidden="true" />
							{isSubmitting ? "Starting experiment" : "Start experiment"}
						</Button>
					</>
				}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="section-stack">
				<Section icon={Tag} title="Setup" titleId="experiment-setup-title">
					<div className="experiment-setup">
						<div className="field">
							<Label htmlFor="experiment-name" icon={Tag}>
								Name
							</Label>
							<Input
								id="experiment-name"
								value={name}
								maxLength={EXPERIMENT_NAME_MAXIMUM_LENGTH}
								required
								placeholder="For example, passages per answer on Hybrid BM25"
								onChange={(event) => setName(event.target.value)}
							/>
						</div>
						<div className="field">
							<Label htmlFor="experiment-knowledge-base" icon={Layers}>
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
										{knowledgeBases.data.map((knowledgeBase) => (
											<SelectItem
												key={knowledgeBase.id}
												value={knowledgeBase.id}
												disabled={!knowledgeBase.ingested}
											>
												{displayNameOf(knowledgeBase)}
												{!knowledgeBase.ingested && (
													<span className="tag tag-warn">No index</span>
												)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							)}
							{knowledgeBases.isPending && (
								<span className="skeleton skeleton-option" />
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
								ingestedKnowledgeBases.length < knowledgeBases.data.length && (
									<p className="hint">
										Knowledge bases marked No index cannot run yet.{" "}
										<Link to="/knowledge-bases">
											Build an index
											<ArrowRight size={12} aria-hidden="true" />
										</Link>
									</p>
								)}
						</div>
						<div className="field">
							<Label htmlFor="experiment-dataset" icon={Database}>
								Dataset
							</Label>
							{!knowledgeBaseId && (
								<p className="hint">Choose a knowledge base first.</p>
							)}
							{knowledgeBaseId && datasets.isPending && (
								<span className="skeleton skeleton-option" />
							)}
							{datasets.isError && (
								<Alert>
									{messageOf(datasets.error, "Could not load datasets.")}
								</Alert>
							)}
							{knowledgeBaseId &&
								datasets.isSuccess &&
								assignedDatasets.length === 0 && (
									<p className="hint">
										No dataset is assigned to this knowledge base.{" "}
										<Link to="/datasets">
											Open Datasets
											<ArrowRight size={12} aria-hidden="true" />
										</Link>
									</p>
								)}
							{assignedDatasets.length > 0 && (
								<Select
									value={datasetId ?? ""}
									onValueChange={setChosenDatasetId}
								>
									<SelectTrigger id="experiment-dataset">
										<SelectValue placeholder="Pick a dataset" />
									</SelectTrigger>
									<SelectContent>
										{assignedDatasets.map((dataset) => (
											<SelectItem
												key={dataset.dataset_id}
												value={dataset.dataset_id}
												disabled={dataset.case_count === 0}
											>
												{dataset.name} · {formatInt(dataset.case_count)} cases
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							)}
							{isJudgedByItsWriter && (
								<p className="hint">
									This dataset was written by the same model that judges
									answers; scores may favour it.
								</p>
							)}
						</div>
						{loadedExecutionDefaults && parallelRuns && (
							<NumberSetting
								id="experiment-parallel-runs"
								title="Parallel runs"
								hint="Runs that execute at the same time. Lower it if a provider rate-limits your key."
								recommendation={`From 1 to ${loadedExecutionDefaults.maximum_concurrent_runs}`}
								defaultText={defaultParallelRunsText}
								draft={parallelRunsDraft}
								value={
									parallelRuns.ok
										? parallelRuns.value
										: loadedExecutionDefaults.max_concurrent_runs
								}
								defaultValue={loadedExecutionDefaults.max_concurrent_runs}
								range={parallelRunsRange(loadedExecutionDefaults)}
								invalid={!parallelRuns.ok}
								error={parallelRuns.ok ? undefined : parallelRuns.message}
								isChanged={
									parallelRunsText !== null &&
									parallelRunsText !== defaultParallelRunsText
								}
								onDraftChange={setParallelRunsText}
								onRestore={() => setParallelRunsText(null)}
							/>
						)}
					</div>
				</Section>
				<Section
					icon={Users}
					title="Contenders"
					titleId="experiment-contenders-title"
					aside={
						<span className="mc-sub mc-mono">
							{formatInt(contenders.length)} of up to {MAXIMUM_CONTENDERS}
						</span>
					}
				>
					<p className="hint contender-legend">
						Each row is one configuration. Every setting sits under the stage it
						tunes; a violet mark shows a value changed from the architecture
						default. Contender 1 is the baseline the scores compare against.
					</p>
					{catalogQuery.isPending && (
						<span className="skeleton contender-skeleton" aria-hidden="true" />
					)}
					{catalogQuery.isError && (
						<Alert>
							{messageOf(
								catalogQuery.error,
								"Could not load the architecture settings.",
							)}
						</Alert>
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
									sharedEmbeddingModel={sharedEmbedding?.model ?? null}
									providers={providers}
									canRemove={contenders.length > 1}
									onChange={(next) => replaceAt(position, next)}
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
									onDuplicate={() =>
										changeContenders((current) => [
											...current.slice(0, position + 1),
											duplicatedContender(current, contender),
											...current.slice(position + 1),
										])
									}
									onRemove={() =>
										changeContenders((current) =>
											current.filter((_, index) => index !== position),
										)
									}
								/>
							))}
						</ol>
					)}
					{catalogQuery.isSuccess && (
						<div className="contender-add">
							<span className="hint">
								{canAddContender
									? "Add a contender with its architecture defaults:"
									: `An experiment holds up to ${MAXIMUM_CONTENDERS} contenders.`}
							</span>
							<span className="contender-add-list">
								{catalogs.map((catalog) => (
									<Button
										key={catalog.strategy}
										type="button"
										variant="text"
										disabled={
											!canAddContender ||
											unavailableStrategies.has(catalog.strategy)
										}
										title={unavailableStrategies.get(catalog.strategy)}
										onClick={() =>
											changeContenders((current) => [
												...current,
												contenderFor(current, catalog.strategy),
											])
										}
									>
										<Plus size={14} aria-hidden="true" />
										{catalog.label}
									</Button>
								))}
							</span>
						</div>
					)}
				</Section>
			</div>
		</form>
	);
}
