import { Link, useNavigate } from "@tanstack/react-router";
import {
	ArrowRight,
	Database,
	Flag,
	FlaskConical,
	Layers,
	LayoutGrid,
	Play,
	SlidersHorizontal,
	Tag,
} from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { useDatasetGenerationModel, useDatasets } from "@/features/datasets";
import {
	DEFAULT_INDEX_ID,
	displayNameOf,
	useIndexCatalog,
	useKnowledgeBases,
} from "@/features/knowledge-bases";
import {
	missingModelMessage,
	useProviderSelections,
	useSettledEmbeddingSelection,
} from "@/features/providers";
import {
	comparedStrategies,
	isStrategyName,
	STRATEGIES,
	STRATEGY_NAMES,
	type StrategyName,
	strategyInfo,
	useStrategyParameters,
} from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { toggled } from "@/shared/lib/set-membership";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";
import { StepBar } from "@/shared/ui/StepBar";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { useSubmitExperiment } from "../api/experiment-mutations";
import { readExperimentRequest } from "../model/experiment-requests";
import type { NewExperimentSearch } from "../model/new-experiment-search";
import { describeRunPlan, runCountOf } from "../model/run-plan";
import { effectiveBaseline, missingRunReasons } from "../model/run-readiness";

const EXPERIMENT_NAME_MAXIMUM_LENGTH = 120;
const PREFERRED_BASELINE: StrategyName = "simple";

export function ExperimentForm({ prefill }: { prefill: NewExperimentSearch }) {
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const { unavailableStrategies, parameterOverridesFor } =
		useStrategyParameters();
	const { selections: providerSelections } = useProviderSelections();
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
	const judgeModel =
		providerSelections.judge_llm?.model || providerSelections.llm?.model;
	const isJudgedByItsWriter =
		generationModel !== null && generationModel === judgeModel;
	const [strategies, setStrategies] = useState<ReadonlySet<StrategyName>>(() =>
		prefill.strategy && isStrategyName(prefill.strategy)
			? new Set([prefill.strategy])
			: new Set(STRATEGY_NAMES),
	);
	const chosenStrategies = comparedStrategies(
		strategies,
		unavailableStrategies,
	);
	const [pickedBaseline, setPickedBaseline] = useState<StrategyName | null>(
		null,
	);
	const baselineStrategy = effectiveBaseline(
		chosenStrategies,
		pickedBaseline,
		PREFERRED_BASELINE,
	);
	const [chosenIndexIds, setChosenIndexIds] = useState<ReadonlySet<string>>(
		new Set([DEFAULT_INDEX_ID]),
	);
	const embedding = useSettledEmbeddingSelection();
	const { catalog: indexCatalog, isLoaded: isIndexCatalogLoaded } =
		useIndexCatalog(knowledgeBaseId ? [knowledgeBaseId] : [], embedding);
	const readyIndexes = knowledgeBaseId
		? (indexCatalog.indexesByKnowledgeBase.get(knowledgeBaseId) ?? []).filter(
				(index) => index.status === "ready",
			)
		: [];
	const indexIds = readyIndexes
		.map((index) => index.index_id)
		.filter((indexId) => chosenIndexIds.has(indexId));
	const runPlan = {
		caseCount,
		strategyCount: chosenStrategies.length,
		indexCount: indexIds.length,
	};
	const hasRuns = runCountOf(runPlan) > 0;
	const missingReasons = missingRunReasons({
		name,
		knowledgeBaseId,
		datasetId,
		strategyCount: chosenStrategies.length,
		indexCount: indexIds.length,
		missingModel: missingModelMessage(providerSelections),
	});
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const chooseKnowledgeBase = (nextKnowledgeBaseId: string) => {
		setChosenKnowledgeBaseId(nextKnowledgeBaseId);
		setChosenDatasetId(null);
		setChosenIndexIds(new Set([DEFAULT_INDEX_ID]));
	};

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const requestRead = readExperimentRequest(
			{
				name,
				knowledgeBaseId,
				datasetId,
				strategies,
				unavailableStrategies,
				baselineStrategy,
				indexIds,
				providers: providerSelections,
			},
			parameterOverridesFor,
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
			await navigate({
				to: "/experiments/$experimentId",
				params: { experimentId: experimentSubmission.experiment_id },
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not start the experiment."));
		}
	};

	const isSubmitting = submitExperiment.isPending;
	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="experiment-form-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<h2 className="panel-title" id="experiment-form-title">
						<FlaskConical className="title-icon" aria-hidden="true" />
						What to compare
					</h2>
				}
				actions={
					<>
						<p className="hint" aria-live="polite">
							{describeRunPlan(runPlan)}
						</p>
						{missingReasons.length > 0 && (
							<ul className="run-blockers" aria-label="Before you can run">
								{missingReasons.map((reason) => (
									<li key={reason}>{reason}</li>
								))}
							</ul>
						)}
						<Button
							type="submit"
							variant="primary"
							disabled={isSubmitting || !hasRuns || missingReasons.length > 0}
							aria-busy={isSubmitting || undefined}
						>
							<Play size={14} aria-hidden="true" />
							{isSubmitting ? "Starting experiment" : "Run experiment"}
						</Button>
					</>
				}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="field">
				<Label htmlFor="experiment-name" icon={Tag}>
					Name
				</Label>
				<Input
					id="experiment-name"
					value={name}
					maxLength={EXPERIMENT_NAME_MAXIMUM_LENGTH}
					required
					placeholder="For example, hybrid vs simple on policies"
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
						{messageOf(knowledgeBases.error, "Could not load knowledge bases.")}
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
			{knowledgeBaseId && (
				<div className="field">
					<Label htmlFor="experiment-dataset" icon={Database}>
						Dataset
					</Label>
					{datasets.isPending && <span className="skeleton skeleton-option" />}
					{datasets.isError && (
						<Alert>
							{messageOf(datasets.error, "Could not load datasets.")}
						</Alert>
					)}
					{datasets.isSuccess && assignedDatasets.length === 0 && (
						<div className="run-actions">
							<p className="hint">
								No dataset is assigned to this knowledge base.
							</p>
							<Button asChild variant="text">
								<Link to="/datasets">
									Open Datasets
									<ArrowRight size={14} aria-hidden="true" />
								</Link>
							</Button>
						</div>
					)}
					{assignedDatasets.length > 0 && (
						<Select value={datasetId ?? ""} onValueChange={setChosenDatasetId}>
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
							This dataset was written by the same model that judges answers;
							scores may favour it.
						</p>
					)}
				</div>
			)}
			<fieldset className="field">
				<legend className="field-label">
					<SlidersHorizontal className="field-label-icon" aria-hidden="true" />
					Architectures
				</legend>
				<div className="options options-inline">
					{STRATEGIES.map((strategy) => (
						<OptionCheckbox
							key={strategy.id}
							isLight
							title={strategy.label}
							checked={
								strategies.has(strategy.id) &&
								!unavailableStrategies.has(strategy.id)
							}
							disabled={unavailableStrategies.has(strategy.id)}
							tooltip={unavailableStrategies.get(strategy.id)}
							onCheckedChange={(isSelected) =>
								setStrategies(
									new Set(toggled(strategies, strategy.id, isSelected)),
								)
							}
						/>
					))}
				</div>
			</fieldset>
			<div className="field">
				<Label htmlFor="experiment-baseline" icon={Flag}>
					Baseline
				</Label>
				{chosenStrategies.length > 0 ? (
					<Select
						value={baselineStrategy ?? undefined}
						onValueChange={(value) =>
							setPickedBaseline(
								chosenStrategies.find((strategy) => strategy === value) ?? null,
							)
						}
					>
						<SelectTrigger id="experiment-baseline">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{chosenStrategies.map((strategy) => (
								<SelectItem key={strategy} value={strategy}>
									{strategyInfo(strategy).label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				) : (
					<p className="hint">Choose an architecture first.</p>
				)}
				<p className="hint">Other scores show the difference from this one.</p>
			</div>
			{knowledgeBaseId && (
				<fieldset className="field" aria-busy={!isIndexCatalogLoaded}>
					<legend className="field-label">
						<LayoutGrid className="field-label-icon" aria-hidden="true" />
						Indexes
					</legend>
					{!isIndexCatalogLoaded && (
						<span className="skeleton skeleton-option" />
					)}
					{isIndexCatalogLoaded && readyIndexes.length === 0 && (
						<p className="hint">This knowledge base has no ready index yet.</p>
					)}
					<div className="options options-inline">
						{readyIndexes.map((index) => (
							<OptionCheckbox
								key={index.index_id}
								isLight
								title={index.index_id}
								meta={`${formatInt(index.chunks)} chunks`}
								checked={chosenIndexIds.has(index.index_id)}
								onCheckedChange={(isSelected) =>
									setChosenIndexIds(
										new Set(
											toggled(chosenIndexIds, index.index_id, isSelected),
										),
									)
								}
							/>
						))}
					</div>
				</fieldset>
			)}
		</form>
	);
}
