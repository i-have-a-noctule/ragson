import { ArrowRight } from 'lucide-react';
import { type SyntheticEvent, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { OptionCheckbox } from '@/components/shared/OptionCheckbox';
import { StatusPill } from '@/components/shared/StatusPill';
import type { KnowledgeBasesState } from '@/hooks/schemas';
import type { ProvidersState } from '@/hooks/useProviders';
import { buildIndex, deleteIndex, messageOf } from '@/lib/api';
import { CHUNKERS, type ChunkingParameter, DEFAULT_INDEX_ID, chunkerInfo, describeIndex, indexIdFor } from '@/lib/chunking';
import { formatInt } from '@/lib/format';
import { indexesOf } from '@/lib/indexes/catalog';
import type { IndexCatalog } from '@/lib/indexes/schemas';
import type { ProviderSelection } from '@/lib/providers/schemas';
import { percentOf } from '@/lib/run/metrics';
import type { ChunkerName, ChunkingConfig, IndexInfo, KnowledgeBaseInfo } from '@/lib/schemas';
import { ChunkerExplainer } from './ChunkerExplainer';
import { ChunkingPreview } from './ChunkingPreview';
import { EmbeddingPicker } from './EmbeddingPicker';
import { KnowledgeBaseDatasets } from './KnowledgeBaseDatasets';

const BAR_DECIMAL_PLACES = 1;
const DELETE_CONFIRMATION_LABEL = 'Delete for good';

type ChunkingDraft = { ok: true; chunking: ChunkingConfig } | { ok: false; message: string; invalidKey: string | null };

type IndexTarget = 'new' | 'replace';

type FormStatus = { message: string; isError: boolean } | null;

const TARGET_HINTS: Record<IndexTarget, string> = {
	new: 'Builds a separate index next to the default one. Select it in Playground or Experiments to compare it against the others.',
	replace:
		'Re-chunks and re-embeds the default index in place. Every run that uses the default index will use this chunking from now on.',
};

interface ChunkingSectionProps {
	knowledgeBases: KnowledgeBasesState;
	catalog: IndexCatalog;
	isCatalogLoaded: boolean;
	providers: ProvidersState;
	catalogEmbedding: ProviderSelection | null;
	isVisible: boolean;
	onCatalogChange: () => Promise<void>;
	onShowDatasets: () => void;
}

const defaultDrafts = (chunker: ChunkerName) =>
	Object.fromEntries(chunkerInfo(chunker).parameters.map((parameter) => [parameter.key, String(parameter.defaultValue)]));

function readParameter(parameter: ChunkingParameter, draft: string | undefined): number | null {
	const parameterValue = Number(draft);
	const isWithinBounds = Number.isInteger(parameterValue) && parameterValue >= parameter.min && parameterValue <= parameter.max;
	return isWithinBounds ? parameterValue : null;
}

function readChunkingDraft(chunker: ChunkerName, drafts: Record<string, string>): ChunkingDraft {
	const info = chunkerInfo(chunker);
	const parameterValues: Record<string, number> = {};
	for (const parameter of info.parameters) {
		const parameterValue = readParameter(parameter, drafts[parameter.key]);
		if (parameterValue === null) {
			const message = `${parameter.label} must be a whole number from ${formatInt(parameter.min)} to ${formatInt(parameter.max)}.`;
			return { ok: false, message, invalidKey: parameter.key };
		}
		parameterValues[parameter.key] = parameterValue;
	}
	const overlapKey = chunker === 'sentence' ? 'sentence_overlap' : 'chunk_overlap';
	const windowKey = chunker === 'sentence' ? 'sentences_per_chunk' : 'chunk_size';
	const isOverlapTooLarge = overlapKey in parameterValues && parameterValues[overlapKey] >= parameterValues[windowKey];
	if (isOverlapTooLarge) {
		return { ok: false, message: 'The overlap must be smaller than the chunk it overlaps.', invalidKey: overlapKey };
	}
	return { ok: true, chunking: { chunker, ...parameterValues } as ChunkingConfig };
}

const readyKnowledgeBases = (knowledgeBases: KnowledgeBasesState): KnowledgeBaseInfo[] =>
	knowledgeBases.status === 'ready' ? knowledgeBases.knowledgeBases : [];

function SizeBar({ measurement, maximum }: { measurement: number | null; maximum: number }) {
	if (measurement === null || maximum <= 0) return null;
	return (
		<span className="bar" aria-hidden="true">
			<span style={{ width: `${percentOf(measurement, maximum).toFixed(BAR_DECIMAL_PLACES)}%` }} />
		</span>
	);
}

function IndexStatus({ index }: { index: IndexInfo }) {
	switch (index.status) {
		case 'building':
			return <StatusPill status="running" label="Building" />;
		case 'failed':
			return <StatusPill status="failed" />;
		default:
			return <StatusPill status="done" label="Ready" showsMarker={false} />;
	}
}

interface DeleteIndexButtonProps {
	index: IndexInfo;
	onDelete: (index: IndexInfo) => Promise<void>;
}

function DeleteIndexButton({ index, onDelete }: DeleteIndexButtonProps) {
	const [isConfirming, setIsConfirming] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const confirmAndDelete = async () => {
		if (!isConfirming) {
			setIsConfirming(true);
			return;
		}
		setIsDeleting(true);
		await onDelete(index);
		setIsDeleting(false);
	};
	return (
		<button
			type="button"
			className="btn btn-quiet"
			disabled={index.status === 'building' || isDeleting}
			onClick={() => void confirmAndDelete()}
		>
			{isConfirming ? DELETE_CONFIRMATION_LABEL : 'Delete'}
		</button>
	);
}

function IndexGroup({ knowledgeBaseId, catalog, onDelete }: { knowledgeBaseId: string; catalog: IndexCatalog; onDelete: (index: IndexInfo) => Promise<void> }) {
	const loadError = catalog.loadErrorsByKnowledgeBase.get(knowledgeBaseId);
	if (loadError) {
		return (
			<div className="block">
				<h3 className="block-title">{knowledgeBaseId}</h3>
				<Alert>{loadError}</Alert>
			</div>
		);
	}
	const indexes = indexesOf(catalog, knowledgeBaseId);
	const largestChunkCount = Math.max(0, ...indexes.map((index) => index.chunks));
	const largestAverage = Math.max(0, ...indexes.map((index) => index.average_chunk_characters ?? 0));
	return (
		<div className="block">
			<h3 className="block-title">{knowledgeBaseId}</h3>
			{indexes.length ? (
				<div className="table-scroll">
					<table className="scoreboard">
						<caption className="sr-only">Indexes of {knowledgeBaseId}</caption>
						<thead>
							<tr>
								<th scope="col" className="sticky-col">
									Index
								</th>
								<th scope="col">Status</th>
								<th scope="col">Chunks</th>
								<th scope="col">Average chunk</th>
								<th scope="col">
									<span className="sr-only">Actions</span>
								</th>
							</tr>
						</thead>
						<tbody>
							{indexes.map((index) => (
								<tr key={index.index_id}>
									<th scope="row" className="sticky-col">
										<span className="strategy-cell">
											<span>
												{index.index_id}
												{index.is_default && (
													<>
														{' '}
														<span className="index-chip">default</span>
													</>
												)}
											</span>
											<span className="strategy-id">{describeIndex(index)}</span>
											{index.error && <p className="row-error">{index.error}</p>}
										</span>
									</th>
									<td>
										<IndexStatus index={index} />
									</td>
									<td>
										<div className="metric">
											<span className="metric-value">{formatInt(index.chunks)}</span>
											<SizeBar measurement={index.chunks} maximum={largestChunkCount} />
										</div>
									</td>
									<td>
										<div className="metric">
											<span className="metric-value">
												{index.average_chunk_characters === null
													? 'n/a'
													: `${formatInt(Math.round(index.average_chunk_characters))} characters`}
											</span>
											<SizeBar measurement={index.average_chunk_characters} maximum={largestAverage} />
										</div>
									</td>
									<td>
										{index.is_default ? (
											<span className="hint">Replace it from the form above</span>
										) : (
											<DeleteIndexButton index={index} onDelete={onDelete} />
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : (
				<p className="hint">No index yet. The backend builds the default one on startup.</p>
			)}
		</div>
	);
}

function FormStatusMessage({ status }: { status: FormStatus }) {
	if (!status) return null;
	return status.isError ? <Alert announces={false}>{status.message}</Alert> : <p className="form-note">{status.message}</p>;
}

export function ChunkingSection({
	knowledgeBases,
	catalog,
	isCatalogLoaded,
	providers,
	catalogEmbedding,
	isVisible,
	onCatalogChange,
	onShowDatasets,
}: ChunkingSectionProps) {
	const knowledgeBaseList = readyKnowledgeBases(knowledgeBases);
	const [deselectedKnowledgeBaseIds, setDeselectedKnowledgeBaseIds] = useState<ReadonlySet<string>>(new Set());
	const [chunker, setChunker] = useState<ChunkerName>(CHUNKERS[0].id);
	const [drafts, setDrafts] = useState<Record<string, string>>(() => defaultDrafts(CHUNKERS[0].id));
	const [target, setTarget] = useState<IndexTarget>('new');
	const [formStatus, setFormStatus] = useState<FormStatus>(null);
	const [isStartingBuild, setIsStartingBuild] = useState(false);
	const [explainedChunker, setExplainedChunker] = useState<ChunkerName | null>(null);
	const [hasEditedSinceCheck, setHasEditedSinceCheck] = useState(true);
	const [embedding, setEmbedding] = useState<ProviderSelection | null>(null);
	const chosenEmbedding = embedding?.model.trim() ? { ...embedding, model: embedding.model.trim() } : null;

	const draft = readChunkingDraft(chunker, drafts);
	const invalidKey = !draft.ok && !hasEditedSinceCheck ? draft.invalidKey : null;
	const selectedKnowledgeBaseIds = knowledgeBaseList
		.map((knowledgeBase) => knowledgeBase.id)
		.filter((knowledgeBaseId) => !deselectedKnowledgeBaseIds.has(knowledgeBaseId));
	const isReplacingDefault = target === 'replace';
	const indexIdPreview = isReplacingDefault ? DEFAULT_INDEX_ID : draft.ok ? indexIdFor(draft.chunking) : 'fix the parameters first';

	const chooseChunker = (nextChunker: ChunkerName) => {
		setChunker(nextChunker);
		setDrafts(defaultDrafts(nextChunker));
	};

	const toggleKnowledgeBase = (knowledgeBaseId: string, isSelected: boolean) => {
		const nextDeselected = new Set(deselectedKnowledgeBaseIds);
		if (isSelected) nextDeselected.delete(knowledgeBaseId);
		else nextDeselected.add(knowledgeBaseId);
		setDeselectedKnowledgeBaseIds(nextDeselected);
	};

	const submitBuilds = async (chunking: ChunkingConfig) => {
		const submissions = await Promise.allSettled(
			selectedKnowledgeBaseIds.map((knowledgeBaseId) =>
				buildIndex(knowledgeBaseId, { chunking, replace_default: isReplacingDefault, embedding: chosenEmbedding }),
			),
		);
		const failures = submissions.flatMap((submission) =>
			submission.status === 'rejected' ? [messageOf(submission.reason, 'The build could not start.')] : [],
		);
		const targetLabel = isReplacingDefault ? 'the default index' : `index ${indexIdFor(chunking)}`;
		setFormStatus(
			failures.length
				? { message: failures.join(' '), isError: true }
				: {
						message: `Building ${targetLabel} for ${selectedKnowledgeBaseIds.join(', ')}. It appears below when ready.`,
						isError: false,
					},
		);
		await onCatalogChange();
	};

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		if (selectedKnowledgeBaseIds.length === 0) {
			setFormStatus({ message: 'Pick at least one knowledge base to index.', isError: true });
			return;
		}
		if (embedding && !chosenEmbedding) {
			setFormStatus({ message: 'Pick an embedding model or set Embedding back to Server default.', isError: true });
			return;
		}
		if (!draft.ok) {
			setHasEditedSinceCheck(false);
			setFormStatus({ message: draft.message, isError: true });
			return;
		}
		setIsStartingBuild(true);
		try {
			await submitBuilds(draft.chunking);
		} finally {
			setIsStartingBuild(false);
		}
	};

	const removeIndex = async (index: IndexInfo) => {
		try {
			await deleteIndex(index.knowledge_base_id, index.index_id, catalogEmbedding);
			setFormStatus({ message: `Deleted index ${index.index_id} of ${index.knowledge_base_id}.`, isError: false });
		} catch (error) {
			setFormStatus({ message: messageOf(error, 'The index could not be deleted.'), isError: true });
		}
		await onCatalogChange();
	};

	const parameters = chunkerInfo(chunker).parameters;
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="chunking-title">
				<h1 className="display" id="chunking-title">
					Chunking
				</h1>
				<p className="subhead">
					Re-index a knowledge base with a different way of splitting its documents, then run the same question against
					each index to see how chunking changes what every architecture retrieves and answers. Every architecture runs
					once per selected index.
				</p>
			</section>

			<form className="index-form" noValidate aria-labelledby="index-form-title" onSubmit={(event) => void submit(event)}>
				<h2 className="panel-title" id="index-form-title">
					Build an index
				</h2>

				<fieldset className="form-step">
					<legend className="form-step-title">
						<span className="side-index">1</span>Knowledge bases
					</legend>
					<div className="options options-inline">
						{knowledgeBases.status === 'loading' && <span className="skeleton skeleton-option" />}
						{knowledgeBases.status !== 'loading' && knowledgeBaseList.length === 0 && <p className="hint">No knowledge bases found.</p>}
						{knowledgeBaseList.map((knowledgeBase) => (
							<OptionCheckbox
								key={knowledgeBase.id}
								isLight
								title={knowledgeBase.id}
								meta={knowledgeBase.ingested ? `${formatInt(knowledgeBase.chunks)} chunks in the default index` : 'not ingested yet'}
								checked={!deselectedKnowledgeBaseIds.has(knowledgeBase.id)}
								onCheckedChange={(isSelected) => toggleKnowledgeBase(knowledgeBase.id, isSelected)}
							/>
						))}
					</div>
				</fieldset>

				<fieldset className="form-step">
					<legend className="form-step-title">
						<span className="side-index">2</span>Chunking strategy
					</legend>
					<div className="chunker-grid">
						{CHUNKERS.map((chunkerOption) => (
							<div key={chunkerOption.id} className="chunker-card">
								<label className="chunker-choice">
									<input
										type="radio"
										name="chunker"
										value={chunkerOption.id}
										checked={chunker === chunkerOption.id}
										onChange={() => chooseChunker(chunkerOption.id)}
									/>
									<span className="chunker-name">{chunkerOption.label}</span>
									<span className="chunker-summary">{chunkerOption.summary}</span>
									<span className="chunker-good-for">{chunkerOption.goodFor}</span>
								</label>
								<button
									type="button"
									className="chunker-explain"
									aria-label={`How ${chunkerOption.label.toLowerCase()} works`}
									onClick={() => setExplainedChunker(chunkerOption.id)}
								>
									How it works
									<ArrowRight aria-hidden="true" />
								</button>
							</div>
						))}
					</div>
				</fieldset>

				<fieldset className="form-step">
					<legend className="form-step-title">
						<span className="side-index">3</span>Parameters
					</legend>
					<div className="parameter-grid">
						{parameters.length === 0 && <p className="hint">This strategy has no parameters.</p>}
						{parameters.map((parameter) => {
							const inputId = `parameter-${parameter.key}`;
							return (
								<div key={`${chunker}-${parameter.key}`} className="field">
									<label className="field-label" htmlFor={inputId}>
										{parameter.label}
									</label>
									<input
										id={inputId}
										className="number-input"
										type="number"
										inputMode="numeric"
										step={1}
										min={parameter.min}
										max={parameter.max}
										value={drafts[parameter.key] ?? ''}
										aria-describedby={`${inputId}-hint`}
										aria-invalid={invalidKey === parameter.key || undefined}
										onChange={(event) => {
											setDrafts({ ...drafts, [parameter.key]: event.target.value });
											setHasEditedSinceCheck(true);
										}}
									/>
									<p className="hint" id={`${inputId}-hint`}>
										{parameter.hint} {formatInt(parameter.min)} to {formatInt(parameter.max)}.
									</p>
								</div>
							);
						})}
					</div>
				</fieldset>

				<fieldset className="form-step">
					<legend className="form-step-title">
						<span className="side-index">4</span>Where it goes
					</legend>
					<div className="segmented">
						<label>
							<input type="radio" name="index_target" value="new" checked={target === 'new'} onChange={() => setTarget('new')} />
							Add as a new index
						</label>
						<label>
							<input
								type="radio"
								name="index_target"
								value="replace"
								checked={target === 'replace'}
								onChange={() => setTarget('replace')}
							/>
							Replace the default index
						</label>
					</div>
					<p className="hint">{TARGET_HINTS[target]}</p>
					<EmbeddingPicker providers={providers} selection={embedding} onSelectionChange={setEmbedding} />
					{chosenEmbedding && (
						<p className="hint">
							Indexes built with another embedding model show up in Playground once that model is picked for the
							Embedding role.
						</p>
					)}
				</fieldset>

				<div className="composer-footer">
					<p className="hint">
						Index id <code className="index-chip">{indexIdPreview}</code>
					</p>
					<button type="submit" className="btn btn-primary" disabled={isStartingBuild} aria-busy={isStartingBuild || undefined}>
						{isStartingBuild ? 'Starting build' : 'Build index'}
					</button>
				</div>
				<div role="status">
					<FormStatusMessage status={formStatus} />
				</div>

				<ChunkingPreview
					knowledgeBaseIds={knowledgeBaseList.map((knowledgeBase) => knowledgeBase.id)}
					chunking={draft.ok ? draft.chunking : null}
					embedding={chosenEmbedding}
				/>
			</form>

			<section className="block" aria-labelledby="index-groups-title">
				<div className="block-head">
					<h2 className="panel-title" id="index-groups-title">
						Indexes
					</h2>
					<p className="hint">
						Building re-embeds every chunk, so it takes as long as the first ingestion. Semantic chunking also embeds
						every sentence first.
					</p>
				</div>
				<div className="index-groups" aria-busy={!isCatalogLoaded}>
					{!isCatalogLoaded && <span className="skeleton skeleton-node" />}
					{isCatalogLoaded && catalog.knowledgeBaseIds.length === 0 && <p className="hint">No knowledge bases found.</p>}
					{isCatalogLoaded &&
						catalog.knowledgeBaseIds.map((knowledgeBaseId) => (
							<IndexGroup key={knowledgeBaseId} knowledgeBaseId={knowledgeBaseId} catalog={catalog} onDelete={removeIndex} />
						))}
				</div>
			</section>

			<KnowledgeBaseDatasets
				knowledgeBaseIds={knowledgeBaseList.map((knowledgeBase) => knowledgeBase.id)}
				isVisible={isVisible}
				onShowDatasets={onShowDatasets}
			/>

			<ChunkerExplainer
				chunker={explainedChunker}
				onClose={() => setExplainedChunker(null)}
				onUseChunker={(chosenChunker) => {
					chooseChunker(chosenChunker);
					setExplainedChunker(null);
				}}
			/>
		</div>
	);
}
