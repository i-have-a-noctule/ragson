import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { messageOf, previewChunking } from '@/lib/api';
import type { ProviderSelection } from '@/lib/providers/schemas';
import { formatInt } from '@/lib/format';
import { scrollBehavior } from '@/lib/motion';
import { overlapWithPrevious } from '@/lib/overlap';
import { FIRST_PAGE, visiblePageNumbers } from '@/lib/pagination';
import type {
	ChunkPreview,
	ChunkSizeBucket,
	ChunkSizeSummary,
	ChunkingConfig,
	ChunkingPreview as ChunkingPreviewModel,
	DocumentChunkingPreview,
} from '@/lib/schemas';

const PREVIEW_DEBOUNCE_MS = 350;
const MIN_HIGHLIGHTED_OVERLAP_CHARACTERS = 8;
const PERCENT = 100;
const BAR_DECIMAL_PLACES = 1;
const SKELETON_CHUNK_COUNT = 3;

type PreviewState =
	| { status: 'loading' }
	| { status: 'ready'; preview: ChunkingPreviewModel }
	| { status: 'failed'; message: string };

interface ChunkingPreviewProps {
	knowledgeBaseIds: string[];
	chunking: ChunkingConfig | null;
	embedding: ProviderSelection | null;
}

const barStyle = (percent: number) => ({ width: `${percent.toFixed(BAR_DECIMAL_PLACES)}%` });

function chunkSizeLimit(chunking: ChunkingConfig): number | null {
	switch (chunking.chunker) {
		case 'fixed_size':
		case 'recursive':
			return chunking.chunk_size;
		case 'semantic':
			return chunking.max_chunk_characters;
		default:
			return null;
	}
}

function bucketLabel(bucket: ChunkSizeBucket): string {
	if (bucket.upper_bound_characters === null) return `${formatInt(bucket.lower_bound_characters)}+`;
	if (bucket.lower_bound_characters === 0) return `under ${formatInt(bucket.upper_bound_characters)}`;
	return `${formatInt(bucket.lower_bound_characters)} to ${formatInt(bucket.upper_bound_characters - 1)}`;
}

function highlightedOverlapLengths(chunks: ChunkPreview[]): number[] {
	return chunks.map((chunk, position) => {
		const previousChunk = chunks[position - 1];
		const overlapLength = previousChunk ? overlapWithPrevious(previousChunk.text, chunk.text) : 0;
		return overlapLength >= MIN_HIGHLIGHTED_OVERLAP_CHARACTERS ? overlapLength : 0;
	});
}

function Summary({ summary }: { summary: ChunkSizeSummary | null }) {
	if (!summary) {
		return (
			<p className="hint">
				Totals for the whole knowledge base are skipped for semantic chunking, because they would embed every sentence
				of every document. Each page below is chunked for real, one page at a time.
			</p>
		);
	}
	const largestBucket = Math.max(1, ...summary.size_buckets.map((bucket) => bucket.chunks));
	const metrics = [
		['Documents', formatInt(summary.documents)],
		['Chunks', formatInt(summary.chunks)],
		['Average', `${formatInt(Math.round(summary.average_characters))} characters`],
		['Smallest', formatInt(summary.smallest_characters)],
		['Largest', formatInt(summary.largest_characters)],
	];
	return (
		<div className="preview-summary-grid">
			<dl className="metric-strip">
				{metrics.map(([label, measurement]) => (
					<div key={label}>
						<dt>{label}</dt>
						<dd>{measurement}</dd>
					</div>
				))}
			</dl>
			<ol className="histogram" aria-label="Chunks by size in characters">
				{summary.size_buckets.map((bucket) => (
					<li key={bucket.lower_bound_characters} className="histogram-row">
						<span className="histogram-label">{bucketLabel(bucket)}</span>
						<span className="bar histogram-bar" aria-hidden="true">
							<span style={barStyle((bucket.chunks / largestBucket) * PERCENT)} />
						</span>
						<span className="histogram-count">{formatInt(bucket.chunks)}</span>
					</li>
				))}
			</ol>
		</div>
	);
}

function Chunk({ chunk, overlapLength, sizeScale }: { chunk: ChunkPreview; overlapLength: number; sizeScale: number }) {
	const widthPercent = sizeScale > 0 ? Math.min((chunk.characters / sizeScale) * PERCENT, PERCENT) : 0;
	return (
		<li className="preview-chunk">
			<div className="preview-chunk-head">
				<span className="tool-index">{chunk.ordinal + 1}</span>
				<span className="preview-chunk-size">{formatInt(chunk.characters)} characters</span>
				<span className="bar" aria-hidden="true">
					<span style={barStyle(widthPercent)} />
				</span>
			</div>
			{chunk.heading_path && <span className="chunk-heading">{chunk.heading_path}</span>}
			<pre className="chunk-text">
				{overlapLength > 0 && (
					<mark className="overlap" title="Repeated from the previous chunk">
						{chunk.text.slice(0, overlapLength)}
					</mark>
				)}
				{chunk.text.slice(overlapLength)}
			</pre>
		</li>
	);
}

function PreviewedDocument({ previewedDocument, sizeScale }: { previewedDocument: DocumentChunkingPreview; sizeScale: number }) {
	const overlapLengths = highlightedOverlapLengths(previewedDocument.chunks);
	const chunkCount = previewedDocument.chunks.length;
	return (
		<article className="preview-document-group">
			<header className="preview-document-head">
				<p className="preview-document-title">{previewedDocument.title}</p>
				<p className="hint">
					<code>{previewedDocument.concept_path}</code> · {formatInt(previewedDocument.characters)} characters split into{' '}
					{formatInt(chunkCount)} {chunkCount === 1 ? 'chunk' : 'chunks'}
				</p>
			</header>
			{chunkCount ? (
				<ol className="preview-chunks">
					{previewedDocument.chunks.map((chunk, position) => (
						<Chunk key={chunk.ordinal} chunk={chunk} overlapLength={overlapLengths[position]} sizeScale={sizeScale} />
					))}
				</ol>
			) : (
				<p className="hint">This document produces no chunks: its body is empty.</p>
			)}
		</article>
	);
}

function showsMissingOverlap(preview: ChunkingPreviewModel): boolean {
	const asksForOverlap = preview.chunking.chunker === 'recursive' && preview.chunking.chunk_overlap > 0;
	const pageShowsNoOverlap = preview.documents.every((previewedDocument) =>
		highlightedOverlapLengths(previewedDocument.chunks).every((overlapLength) => overlapLength === 0),
	);
	return asksForOverlap && pageShowsNoOverlap;
}

function Documents({ preview }: { preview: ChunkingPreviewModel }) {
	const limit = chunkSizeLimit(preview.chunking);
	const largestOnPage = Math.max(
		0,
		...preview.documents.flatMap((previewedDocument) => previewedDocument.chunks.map((chunk) => chunk.characters)),
	);
	const sizeScale = limit ?? largestOnPage;
	return (
		<>
			<p className="hint">
				{limit
					? `Bars show each chunk against the ${formatInt(limit)} character limit.`
					: 'Bars compare chunks with the largest one on this page.'}{' '}
				Highlighted text repeats the end of the previous chunk.
			</p>
			{showsMissingOverlap(preview) && (
				<p className="form-note">
					No overlap appears on this page. Recursive splitting only repeats whole pieces (paragraphs, lines, sentences)
					that fit inside the overlap size, so with long paragraphs the overlap has no effect. Fixed size and sentence
					windows always overlap.
				</p>
			)}
			{preview.documents.map((previewedDocument) => (
				<PreviewedDocument key={previewedDocument.concept_path} previewedDocument={previewedDocument} sizeScale={sizeScale} />
			))}
		</>
	);
}

function PageNavigation({ preview, label, onPage }: { preview: ChunkingPreviewModel; label: string; onPage: (page: number) => void }) {
	const { page, page_count: pageCount, documents_per_page: documentsPerPage, total_documents: totalDocuments } = preview;
	const firstDocument = (page - 1) * documentsPerPage + 1;
	const lastDocument = Math.min(page * documentsPerPage, totalDocuments);
	return (
		<nav className="preview-pages" aria-label={label}>
			<p className="preview-range">
				Documents {formatInt(firstDocument)} to {formatInt(lastDocument)} of {formatInt(totalDocuments)} · page {page} of{' '}
				{pageCount}
			</p>
			<div className="preview-page-controls">
				<button
					type="button"
					className="preview-page preview-page-step"
					disabled={page === FIRST_PAGE}
					aria-label="Previous page"
					onClick={() => onPage(page - 1)}
				>
					<ArrowLeft size={16} aria-hidden="true" />
				</button>
				<div className="preview-page-list">
					{visiblePageNumbers(page, pageCount).map((pageNumber, position) =>
						pageNumber === null ? (
							<span key={`gap-${position}`} className="preview-page-gap" aria-hidden="true">
								…
							</span>
						) : (
							<button
								key={pageNumber}
								type="button"
								className="preview-page"
								aria-current={pageNumber === page ? 'page' : undefined}
								aria-label={`Page ${pageNumber}`}
								onClick={() => onPage(pageNumber)}
							>
								{pageNumber}
							</button>
						),
					)}
				</div>
				<button
					type="button"
					className="preview-page preview-page-step"
					disabled={page === pageCount}
					aria-label="Next page"
					onClick={() => onPage(page + 1)}
				>
					<ArrowRight size={16} aria-hidden="true" />
				</button>
			</div>
		</nav>
	);
}

const describeWork = (chunking: ChunkingConfig) =>
	chunking.chunker === 'semantic' ? "Embedding this page's sentences to find the topic shifts." : 'Chunking the knowledge base.';

export function ChunkingPreview({ knowledgeBaseIds, chunking, embedding }: ChunkingPreviewProps) {
	const [selectedKnowledgeBaseId, setSelectedKnowledgeBaseId] = useState<string | null>(null);
	const [page, setPage] = useState(FIRST_PAGE);
	const [previewState, setPreviewState] = useState<PreviewState>({ status: 'loading' });
	const [isWorking, setIsWorking] = useState(false);
	const topNavigation = useRef<HTMLDivElement>(null);
	const knowledgeBaseId =
		selectedKnowledgeBaseId && knowledgeBaseIds.includes(selectedKnowledgeBaseId) ? selectedKnowledgeBaseId : (knowledgeBaseIds[0] ?? null);
	const chunkingKey = chunking ? JSON.stringify(chunking) : null;
	const embeddingKey = embedding ? JSON.stringify(embedding) : null;

	useEffect(() => setPage(FIRST_PAGE), [chunkingKey, knowledgeBaseId]);

	useEffect(() => {
		if (!chunkingKey || !knowledgeBaseId) return;
		const requestedChunking = JSON.parse(chunkingKey) as ChunkingConfig;
		const requestedEmbedding = embeddingKey ? (JSON.parse(embeddingKey) as ProviderSelection) : null;
		let isCurrent = true;
		const previewTimer = window.setTimeout(async () => {
			setIsWorking(true);
			try {
				const preview = await previewChunking(knowledgeBaseId, requestedChunking, page, requestedEmbedding);
				if (isCurrent) setPreviewState({ status: 'ready', preview });
			} catch (error) {
				if (isCurrent) setPreviewState({ status: 'failed', message: messageOf(error, 'The preview could not be generated.') });
			} finally {
				if (isCurrent) setIsWorking(false);
			}
		}, PREVIEW_DEBOUNCE_MS);
		return () => {
			isCurrent = false;
			window.clearTimeout(previewTimer);
		};
	}, [chunkingKey, embeddingKey, knowledgeBaseId, page]);

	const showPage = (nextPage: number) => {
		setPage(nextPage);
		topNavigation.current?.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
	};

	const preview = previewState.status === 'ready' ? previewState.preview : null;
	return (
		<section className="form-step chunking-preview" aria-labelledby="chunking-preview-title" aria-busy={isWorking}>
			<h3 className="form-step-title" id="chunking-preview-title">
				<span className="side-index">5</span>Preview every chunk
			</h3>
			<p className="hint">
				The raw chunks this strategy produces for the whole knowledge base, generated on the fly without embedding or
				saving anything. Documents are split into pages so only one page renders at a time. It refreshes as you change
				the strategy or its parameters.
			</p>
			<div className="preview-toolbar">
				<div className="field preview-kb-field">
					<label className="field-label" htmlFor="preview-kb">
						Knowledge base
					</label>
					<select
						id="preview-kb"
						className="select-input"
						value={knowledgeBaseId ?? ''}
						disabled={knowledgeBaseIds.length <= 1}
						onChange={(event) => setSelectedKnowledgeBaseId(event.target.value)}
					>
						{knowledgeBaseIds.map((id) => (
							<option key={id} value={id}>
								{id}
							</option>
						))}
					</select>
				</div>
				<p className="preview-status" role="status">
					{isWorking && chunking ? describeWork(chunking) : ''}
				</p>
			</div>
			<div className="preview-summary">{preview && <Summary summary={preview.knowledge_base_summary} />}</div>
			<div ref={topNavigation}>{preview && <PageNavigation preview={preview} label="Preview pages" onPage={showPage} />}</div>
			<div className="preview-document">
				{previewState.status === 'loading' && (
					<div className="preview-chunks" aria-hidden="true">
						{Array.from({ length: SKELETON_CHUNK_COUNT }, (_, position) => (
							<span key={position} className="skeleton skeleton-chunk" />
						))}
					</div>
				)}
				{previewState.status === 'failed' && <Alert>{previewState.message}</Alert>}
				{preview && <Documents preview={preview} />}
			</div>
			{preview && <PageNavigation preview={preview} label="Preview pages, bottom" onPage={showPage} />}
		</section>
	);
}
