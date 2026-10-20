import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useRef, useState } from "react";
import type { ProviderSelection } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { useDebouncedValue } from "@/shared/hooks/useDebouncedValue";
import { formatInt } from "@/shared/lib/format";
import { scrollBehavior } from "@/shared/lib/motion";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Alert } from "@/shared/ui/Alert";
import { chunkingPreviewQueryOptions } from "../api/knowledge-base-queries";
import {
	bucketLabel,
	chunkSizeLimit,
	describePreviewWork,
	highlightedOverlapLengths,
	showsMissingOverlap,
} from "../model/chunking-preview";
import type {
	ChunkingConfig,
	ChunkingPreview as ChunkingPreviewModel,
	ChunkPreview,
	ChunkSizeSummary,
	DocumentChunkingPreview,
} from "../model/knowledge-base-types";
import { FIRST_PAGE, pageSlots } from "../model/preview-pages";

const PREVIEW_DEBOUNCE_MS = 350;
const WHOLE_DOCUMENT_CHUNKING: ChunkingConfig = { chunker: "whole_doc" };
const PERCENT = 100;
const BAR_DECIMAL_PLACES = 1;
const SKELETON_CHUNK_COUNT = 3;

interface ChunkingPreviewProps {
	knowledgeBaseIds: string[];
	chunking: ChunkingConfig | null;
	embedding: ProviderSelection | null;
}

const barStyle = (percent: number) => ({
	width: `${percent.toFixed(BAR_DECIMAL_PLACES)}%`,
});

function Summary({ summary }: { summary: ChunkSizeSummary | null }) {
	if (!summary) {
		return (
			<p className="hint">
				Totals for the whole knowledge base are skipped for semantic chunking,
				because they would embed every sentence of every document. Each page
				below is chunked for real, one page at a time.
			</p>
		);
	}
	const largestBucket = Math.max(
		1,
		...summary.size_buckets.map((bucket) => bucket.chunks),
	);
	const metrics = [
		["Documents", formatInt(summary.documents)],
		["Chunks", formatInt(summary.chunks)],
		[
			"Average",
			`${formatInt(Math.round(summary.average_characters))} characters`,
		],
		["Smallest", formatInt(summary.smallest_characters)],
		["Largest", formatInt(summary.largest_characters)],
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
							<span
								style={barStyle((bucket.chunks / largestBucket) * PERCENT)}
							/>
						</span>
						<span className="histogram-count">{formatInt(bucket.chunks)}</span>
					</li>
				))}
			</ol>
		</div>
	);
}

function Chunk({
	chunk,
	overlapLength,
	sizeScale,
}: {
	chunk: ChunkPreview;
	overlapLength: number;
	sizeScale: number;
}) {
	const widthPercent =
		sizeScale > 0
			? Math.min((chunk.characters / sizeScale) * PERCENT, PERCENT)
			: 0;
	return (
		<li className="preview-chunk">
			<div className="preview-chunk-head">
				<span className="tool-index">{chunk.ordinal + 1}</span>
				<span className="preview-chunk-size">
					{formatInt(chunk.characters)} characters
				</span>
				<span className="bar" aria-hidden="true">
					<span style={barStyle(widthPercent)} />
				</span>
			</div>
			{chunk.heading_path && (
				<span className="chunk-heading">{chunk.heading_path}</span>
			)}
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

function PreviewedDocument({
	previewedDocument,
	sizeScale,
}: {
	previewedDocument: DocumentChunkingPreview;
	sizeScale: number;
}) {
	const overlapLengths = highlightedOverlapLengths(previewedDocument.chunks);
	const chunkCount = previewedDocument.chunks.length;
	return (
		<article className="preview-document-group">
			<header className="preview-document-head">
				<p className="preview-document-title">{previewedDocument.title}</p>
				<p className="hint">
					<code>{previewedDocument.concept_path}</code> ·{" "}
					{formatInt(previewedDocument.characters)} characters split into{" "}
					{formatInt(chunkCount)} {chunkCount === 1 ? "chunk" : "chunks"}
				</p>
			</header>
			{chunkCount ? (
				<ol className="preview-chunks">
					{previewedDocument.chunks.map((chunk, position) => (
						<Chunk
							key={chunk.ordinal}
							chunk={chunk}
							overlapLength={overlapLengths[position]}
							sizeScale={sizeScale}
						/>
					))}
				</ol>
			) : (
				<p className="hint">
					This document produces no chunks: its body is empty.
				</p>
			)}
		</article>
	);
}

function Documents({ preview }: { preview: ChunkingPreviewModel }) {
	const limit = chunkSizeLimit(preview.chunking);
	const largestOnPage = Math.max(
		0,
		...preview.documents.flatMap((previewedDocument) =>
			previewedDocument.chunks.map((chunk) => chunk.characters),
		),
	);
	const sizeScale = limit ?? largestOnPage;
	return (
		<>
			<p className="hint">
				{limit
					? `Bars show each chunk against the ${formatInt(limit)} character limit.`
					: "Bars compare chunks with the largest one on this page."}{" "}
				Highlighted text repeats the end of the previous chunk.
			</p>
			{showsMissingOverlap(preview) && (
				<p className="form-note">
					No overlap appears on this page. Recursive splitting only repeats
					whole pieces (paragraphs, lines, sentences) that fit inside the
					overlap size, so with long paragraphs the overlap has no effect. Fixed
					size and sentence windows always overlap.
				</p>
			)}
			{preview.documents.map((previewedDocument) => (
				<PreviewedDocument
					key={previewedDocument.concept_path}
					previewedDocument={previewedDocument}
					sizeScale={sizeScale}
				/>
			))}
		</>
	);
}

function PageNavigation({
	preview,
	label,
	onPage,
}: {
	preview: ChunkingPreviewModel;
	label: string;
	onPage: (page: number) => void;
}) {
	const {
		page,
		page_count: pageCount,
		documents_per_page: documentsPerPage,
		total_documents: totalDocuments,
	} = preview;
	const firstDocument = (page - 1) * documentsPerPage + 1;
	const lastDocument = Math.min(page * documentsPerPage, totalDocuments);
	return (
		<nav className="preview-pages" aria-label={label}>
			<p className="preview-range">
				Documents {formatInt(firstDocument)} to {formatInt(lastDocument)} of{" "}
				{formatInt(totalDocuments)} · page {page} of {pageCount}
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
					{pageSlots(page, pageCount).map((slot) =>
						slot.kind === "gap" ? (
							<span
								key={slot.key}
								className="preview-page-gap"
								aria-hidden="true"
							>
								…
							</span>
						) : (
							<button
								key={slot.key}
								type="button"
								className="preview-page"
								aria-current={slot.pageNumber === page ? "page" : undefined}
								aria-label={`Page ${slot.pageNumber}`}
								onClick={() => onPage(slot.pageNumber)}
							>
								{slot.pageNumber}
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

export function ChunkingPreview({
	knowledgeBaseIds,
	chunking,
	embedding,
}: ChunkingPreviewProps) {
	const [selectedKnowledgeBaseId, setSelectedKnowledgeBaseId] = useState<
		string | null
	>(null);
	const [pageChoice, setPageChoice] = useState({
		previewKey: "",
		page: FIRST_PAGE,
	});
	const topNavigation = useRef<HTMLDivElement>(null);
	const knowledgeBaseId =
		selectedKnowledgeBaseId &&
		knowledgeBaseIds.includes(selectedKnowledgeBaseId)
			? selectedKnowledgeBaseId
			: (knowledgeBaseIds[0] ?? null);
	const previewKey = `${knowledgeBaseId}|${JSON.stringify(chunking)}`;
	const page =
		pageChoice.previewKey === previewKey ? pageChoice.page : FIRST_PAGE;
	const requestKey =
		chunking && knowledgeBaseId
			? JSON.stringify({ previewKey, page, embedding })
			: null;
	const settledRequestKey = useDebouncedValue(requestKey, PREVIEW_DEBOUNCE_MS);
	const isRequestSettled =
		requestKey !== null && settledRequestKey === requestKey;
	const previewQuery = useQuery({
		...chunkingPreviewQueryOptions(
			knowledgeBaseId ?? "",
			chunking ?? WHOLE_DOCUMENT_CHUNKING,
			page,
			embedding,
		),
		enabled: isRequestSettled,
	});
	const isWorking = previewQuery.isFetching;

	const showPage = (nextPage: number) => {
		setPageChoice({ previewKey, page: nextPage });
		topNavigation.current?.scrollIntoView({
			block: "start",
			behavior: scrollBehavior(),
		});
	};

	const preview = previewQuery.data ?? null;
	return (
		<section
			className="form-step chunking-preview"
			aria-labelledby="chunking-preview-title"
			aria-busy={isWorking}
		>
			<h3 className="form-step-title" id="chunking-preview-title">
				<span className="side-index">5</span>Preview every chunk
			</h3>
			<p className="hint">
				The raw chunks this strategy produces for the whole knowledge base,
				generated on the fly without embedding or saving anything. Documents are
				split into pages so only one page renders at a time. It refreshes as you
				change the strategy or its parameters.
			</p>
			<div className="preview-toolbar">
				<div className="field preview-knowledge-base-field">
					<label className="field-label" htmlFor="preview-knowledge-base">
						Knowledge base
					</label>
					<select
						id="preview-knowledge-base"
						className="select-input"
						value={knowledgeBaseId ?? ""}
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
					{isWorking && chunking ? describePreviewWork(chunking) : ""}
				</p>
			</div>
			<div className="preview-summary">
				{preview && <Summary summary={preview.knowledge_base_summary} />}
			</div>
			<div ref={topNavigation}>
				{preview && (
					<PageNavigation
						preview={preview}
						label="Preview pages"
						onPage={showPage}
					/>
				)}
			</div>
			<div className="preview-document">
				{previewQuery.isPending && (
					<div className="preview-chunks" aria-hidden="true">
						{placeholderKeys(SKELETON_CHUNK_COUNT).map((placeholderKey) => (
							<span key={placeholderKey} className="skeleton skeleton-chunk" />
						))}
					</div>
				)}
				{previewQuery.isError && (
					<Alert>
						{messageOf(
							previewQuery.error,
							"The preview could not be generated.",
						)}
					</Alert>
				)}
				{preview && <Documents preview={preview} />}
			</div>
			{preview && (
				<PageNavigation
					preview={preview}
					label="Preview pages, bottom"
					onPage={showPage}
				/>
			)}
		</section>
	);
}
