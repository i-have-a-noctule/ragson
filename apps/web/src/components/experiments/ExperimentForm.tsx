import { type SyntheticEvent, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { OptionCheckbox } from '@/components/shared/OptionCheckbox';
import type { KnowledgeBasesState } from '@/hooks/schemas';
import { useDatasets } from '@/hooks/useDatasets';
import { messageOf, submitExperiment } from '@/lib/api';
import { DEFAULT_INDEX_ID } from '@/lib/chunking';
import { comparedStrategies, readExperimentRequest } from '@/lib/experiments/requests';
import { formatInt } from '@/lib/format';
import { indexesOf } from '@/lib/indexes/catalog';
import type { IndexCatalog } from '@/lib/indexes/schemas';
import type { ProviderSelections } from '@/lib/providers/schemas';
import type { StrategyName, StrategyParameterOverrides } from '@/lib/schemas';
import { STRATEGIES, strategyInfo, type UnavailableStrategies } from '@/lib/strategies';

const EXPERIMENT_NAME_MAXIMUM_LENGTH = 120;
const FIRST_SELECTED_BASELINE = '';

type SubmissionState = { status: 'idle' } | { status: 'submitting' } | { status: 'failed'; message: string };

interface ExperimentFormProps {
	knowledgeBases: KnowledgeBasesState;
	indexCatalog: IndexCatalog;
	isIndexCatalogLoaded: boolean;
	unavailableStrategies: UnavailableStrategies;
	providerSelections: ProviderSelections;
	parameterOverridesFor: (strategies: StrategyName[]) => StrategyParameterOverrides;
	onShowDatasets: () => void;
	onSubmitted: (experimentId: string) => void;
}

const toggled = <Value,>(values: ReadonlySet<Value>, value: Value, isSelected: boolean) => {
	const nextValues = new Set(values);
	if (isSelected) nextValues.add(value);
	else nextValues.delete(value);
	return nextValues;
};

export function ExperimentForm({
	knowledgeBases,
	indexCatalog,
	isIndexCatalogLoaded,
	unavailableStrategies,
	providerSelections,
	parameterOverridesFor,
	onShowDatasets,
	onSubmitted,
}: ExperimentFormProps) {
	const ingestedKnowledgeBases =
		knowledgeBases.status === 'ready' ? knowledgeBases.knowledgeBases.filter((knowledgeBase) => knowledgeBase.ingested) : [];
	const [name, setName] = useState('');
	const [chosenKnowledgeBaseId, setChosenKnowledgeBaseId] = useState<string | null>(null);
	const knowledgeBaseId = chosenKnowledgeBaseId ?? ingestedKnowledgeBases[0]?.id ?? null;
	const datasets = useDatasets(knowledgeBaseId);
	const assignedDatasets = knowledgeBaseId && datasets.state.status === 'ready' ? datasets.state.datasets : [];
	const [chosenDatasetId, setChosenDatasetId] = useState<string | null>(null);
	const runnableDatasets = assignedDatasets.filter((dataset) => dataset.case_count > 0);
	const isChosenDatasetRunnable = runnableDatasets.some((dataset) => dataset.dataset_id === chosenDatasetId);
	const datasetId = isChosenDatasetRunnable ? chosenDatasetId : (runnableDatasets[0]?.dataset_id ?? null);
	const caseCount = assignedDatasets.find((dataset) => dataset.dataset_id === datasetId)?.case_count ?? 0;
	const [strategies, setStrategies] = useState<ReadonlySet<StrategyName>>(
		() => new Set(STRATEGIES.map((strategy) => strategy.id)),
	);
	const chosenStrategies = comparedStrategies(strategies, unavailableStrategies);
	const [baselineStrategy, setBaselineStrategy] = useState<StrategyName | null>(null);
	const [chosenIndexIds, setChosenIndexIds] = useState<ReadonlySet<string>>(new Set([DEFAULT_INDEX_ID]));
	const readyIndexes = knowledgeBaseId
		? indexesOf(indexCatalog, knowledgeBaseId).filter((index) => index.status === 'ready')
		: [];
	const indexIds = readyIndexes.map((index) => index.index_id).filter((indexId) => chosenIndexIds.has(indexId));
	const runCount = caseCount * chosenStrategies.length * indexIds.length;
	const [submission, setSubmission] = useState<SubmissionState>({ status: 'idle' });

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
			setSubmission({ status: 'failed', message: requestRead.message });
			return;
		}
		setSubmission({ status: 'submitting' });
		try {
			const experimentSubmission = await submitExperiment(requestRead.request);
			onSubmitted(experimentSubmission.experiment_id);
		} catch (error) {
			setSubmission({ status: 'failed', message: messageOf(error, 'Could not start the experiment.') });
		}
	};

	const isSubmitting = submission.status === 'submitting';
	return (
		<form className="record-form" noValidate aria-labelledby="experiment-form-title" onSubmit={(event) => void submit(event)}>
			<h2 className="panel-title" id="experiment-form-title">
				New experiment
			</h2>
			<div className="field">
				<label className="field-label" htmlFor="experiment-name">
					Name
				</label>
				<input
					id="experiment-name"
					className="field-input"
					value={name}
					maxLength={EXPERIMENT_NAME_MAXIMUM_LENGTH}
					required
					placeholder="For example, hybrid vs simple on policies"
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
			<div className="field">
				{ingestedKnowledgeBases.length > 0 ? (
					<>
						<label className="field-label" htmlFor="experiment-knowledge-base">
							Knowledge base
						</label>
						<select
							id="experiment-knowledge-base"
							className="select-input"
							value={knowledgeBaseId ?? ''}
							onChange={(event) => chooseKnowledgeBase(event.target.value)}
						>
							{ingestedKnowledgeBases.map((knowledgeBase) => (
								<option key={knowledgeBase.id} value={knowledgeBase.id}>
									{knowledgeBase.id}
								</option>
							))}
						</select>
					</>
				) : (
					<span className="field-label">Knowledge base</span>
				)}
				{knowledgeBases.status === 'loading' && <span className="skeleton skeleton-option" />}
				{knowledgeBases.status === 'failed' && <Alert>{knowledgeBases.message}</Alert>}
				{knowledgeBases.status === 'ready' && ingestedKnowledgeBases.length === 0 && (
					<p className="hint">Ingest a knowledge base in Knowledge bases first.</p>
				)}
			</div>
			{knowledgeBaseId && (
				<div className="field">
					<label className="field-label" htmlFor="experiment-dataset">
						Dataset
					</label>
					{datasets.state.status === 'loading' && <span className="skeleton skeleton-option" />}
					{datasets.state.status === 'failed' && <Alert>{datasets.state.message}</Alert>}
					{datasets.state.status === 'ready' && assignedDatasets.length === 0 && (
						<div className="run-actions">
							<p className="hint">No dataset is assigned to this knowledge base.</p>
							<button type="button" className="btn btn-quiet" onClick={onShowDatasets}>
								Open Datasets
							</button>
						</div>
					)}
					{assignedDatasets.length > 0 && (
						<select
							id="experiment-dataset"
							className="select-input"
							value={datasetId ?? ''}
							onChange={(event) => setChosenDatasetId(event.target.value)}
						>
							{assignedDatasets.map((dataset) => (
								<option key={dataset.dataset_id} value={dataset.dataset_id} disabled={dataset.case_count === 0}>
									{dataset.name} · {formatInt(dataset.case_count)} cases
								</option>
							))}
						</select>
					)}
				</div>
			)}
			<fieldset className="field">
				<legend className="field-label">Architectures</legend>
				<div className="options options-inline">
					{STRATEGIES.map((strategy) => (
						<OptionCheckbox
							key={strategy.id}
							isLight
							title={strategy.label}
							checked={strategies.has(strategy.id) && !unavailableStrategies.has(strategy.id)}
							disabled={unavailableStrategies.has(strategy.id)}
							tooltip={unavailableStrategies.get(strategy.id)}
							onCheckedChange={(isSelected) => setStrategies(toggled(strategies, strategy.id, isSelected))}
						/>
					))}
				</div>
			</fieldset>
			<div className="field">
				<label className="field-label" htmlFor="experiment-baseline">
					Baseline
				</label>
				<select
					id="experiment-baseline"
					className="select-input"
					value={baselineStrategy ?? FIRST_SELECTED_BASELINE}
					onChange={(event) =>
						setBaselineStrategy(chosenStrategies.find((strategy) => strategy === event.target.value) ?? null)
					}
				>
					<option value={FIRST_SELECTED_BASELINE}>First selected</option>
					{chosenStrategies.map((strategy) => (
						<option key={strategy} value={strategy}>
							{strategyInfo(strategy).label}
						</option>
					))}
				</select>
			</div>
			{knowledgeBaseId && (
				<fieldset className="field" aria-busy={!isIndexCatalogLoaded}>
					<legend className="field-label">Indexes</legend>
					{!isIndexCatalogLoaded && <span className="skeleton skeleton-option" />}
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
								onCheckedChange={(isSelected) => setChosenIndexIds(toggled(chosenIndexIds, index.index_id, isSelected))}
							/>
						))}
					</div>
				</fieldset>
			)}
			<div className="composer-footer">
				<p className="hint" aria-live="polite">
					{formatInt(caseCount)} questions × {formatInt(chosenStrategies.length)} architectures × {formatInt(indexIds.length)}{' '}
					indexes = {formatInt(runCount)} runs
				</p>
				<button type="submit" className="btn btn-primary" disabled={isSubmitting} aria-busy={isSubmitting || undefined}>
					{isSubmitting ? 'Starting experiment' : 'Run experiment'}
				</button>
			</div>
			{submission.status === 'failed' && <Alert>{submission.message}</Alert>}
		</form>
	);
}
