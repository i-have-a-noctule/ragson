import type { UseQueryResult } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { scrollBehavior } from "@/shared/lib/motion";
import { scrollWithin } from "@/shared/lib/scroll-within";
import { toggled } from "@/shared/lib/set-membership";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	ChevronRightIcon,
	DocumentIcon,
	FileIcon,
	FolderIcon,
	FolderOpenIcon,
	RefreshIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Loader } from "@/shared/ui/Loader";
import {
	chunkAtLine,
	chunksUnder,
	countsAreDeferred,
	documentsMatching,
	type ExplorerDocument,
	explorerDocumentsOf,
	foldersOf,
	MAX_MAPPED_CHUNKS,
	SEMANTIC_PREVIEW_NOTICE,
	steppedPath,
	treeOrderOf,
} from "../model/chunk-explorer";
import {
	chunkSizeLimit,
	highlightedOverlapLengths,
} from "../model/chunking-preview";
import { type DraftTreeNode, draftTreeOf } from "../model/draft-tree";
import type {
	ChunkingPreview,
	ChunkPreview,
} from "../model/knowledge-base-types";
import { uploadedPathOf } from "../model/upload-limits";
import { FileBreadcrumb } from "./BundleBrowser";
import { UnreadDocumentNotice } from "./DocumentParserField";
import { PreviewedChunks } from "./PreviewedChunks";

/** How far under the top edge of the viewer a chunk counts as the one on the screen. */
const READING_LINE = 48;
const PREVIOUS_KEYS = new Set(["ArrowLeft", "ArrowUp"]);
const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown"]);
const NO_PATHS: readonly string[] = [];

interface DocumentTreeProps {
	nodes: readonly DraftTreeNode<ExplorerDocument>[];
	shownPath: string | null;
	collapsedPaths: readonly string[];
	onChoose: (path: string) => void;
	onToggle: (path: string, isCollapsed: boolean) => void;
}

function ChunkCount({ chunks }: { chunks: number | null }) {
	if (chunks === null) return null;
	return (
		<span
			className="bundle-tree-count"
			title={`${formatInt(chunks)} ${chunks === 1 ? "chunk" : "chunks"}`}
		>
			{formatInt(chunks)}
		</span>
	);
}

/** Memoised: a large tree would render again on each key typed in the form around it. */
const DocumentTree = memo(function DocumentTree({
	nodes,
	shownPath,
	collapsedPaths,
	onChoose,
	onToggle,
}: DocumentTreeProps) {
	return nodes.map((node) => {
		if (node.kind === "folder") {
			const isCollapsed = collapsedPaths.includes(node.path);
			const BranchIcon = isCollapsed ? FolderIcon : FolderOpenIcon;
			return (
				<li key={`folder:${node.path}`} className="bundle-tree-branch">
					<button
						type="button"
						className="bundle-tree-folder"
						aria-expanded={!isCollapsed}
						onClick={() => onToggle(node.path, !isCollapsed)}
					>
						<ChevronRightIcon
							className="bundle-tree-chevron"
							aria-hidden="true"
						/>
						<BranchIcon className="bundle-tree-icon" aria-hidden="true" />
						<span className="chunk-tree-folder">
							{node.name}
							<small>{formatInt(node.fileCount)}</small>
						</span>
						<ChunkCount chunks={chunksUnder(node.children)} />
					</button>
					{!isCollapsed && (
						<ul>
							<DocumentTree
								nodes={node.children}
								shownPath={shownPath}
								collapsedPaths={collapsedPaths}
								onChoose={onChoose}
								onToggle={onToggle}
							/>
						</ul>
					)}
				</li>
			);
		}
		const { entry } = node;
		return (
			<li key={entry.path}>
				<button
					type="button"
					className="bundle-tree-file"
					data-kind="concept"
					aria-current={entry.path === shownPath || undefined}
					title={entry.path}
					onClick={() => onChoose(entry.path)}
				>
					<DocumentIcon className="bundle-tree-icon" aria-hidden="true" />
					<span className="bundle-tree-name">{uploadedPathOf(node.name)}</span>
					<ChunkCount chunks={entry.chunks} />
				</button>
			</li>
		);
	});
});

interface ChunkMapProps {
	chunks: readonly ChunkPreview[];
	overlapLengths: readonly number[];
	current: number;
	onChoose: (position: number) => void;
}

/** The document as one bar: a segment for each chunk, as wide as the new text it holds. */
function ChunkMap({
	chunks,
	overlapLengths,
	current,
	onChoose,
}: ChunkMapProps) {
	return (
		<div className="chunk-map">
			{chunks.map((chunk, position) => {
				const label = `Chunk ${position + 1}, ${formatInt(chunk.characters)} characters`;
				return (
					<button
						key={chunk.ordinal}
						type="button"
						className="chunk-map-segment"
						style={{
							flexGrow: Math.max(
								1,
								chunk.characters - overlapLengths[position],
							),
						}}
						aria-label={`Go to ${label.toLowerCase()}`}
						aria-current={position === current || undefined}
						title={label}
						onClick={() => onChoose(position)}
					>
						{position + 1}
					</button>
				);
			})}
		</div>
	);
}

const isTyping = (target: EventTarget) =>
	target instanceof HTMLElement &&
	(target.isContentEditable ||
		["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

interface ChunkExplorerProps {
	preview: UseQueryResult<ChunkingPreview>;
	/** The document the reader picked, or null for the first one. */
	chosenPath: string | null;
	onChoose: (path: string) => void;
	/** The parser of the index; null when it reads the parse of the knowledge base. */
	parserLabel?: string | null;
	/** The uploaded files that the parse of the knowledge base found no text in. */
	pathsWithoutText: ReadonlySet<string>;
}

/** Every document of the knowledge base in its tree, beside the chunks of the open one. */
export function ChunkExplorer({
	preview,
	chosenPath,
	onChoose,
	parserLabel = null,
	pathsWithoutText,
}: ChunkExplorerProps) {
	const [collapsedPaths, setCollapsedPaths] = useState<string[]>([]);
	const [searchText, setSearchText] = useState("");
	const [currentChunk, setCurrentChunk] = useState(0);
	const [explorer, setExplorer] = useState<HTMLElement | null>(null);
	const tree = useRef<HTMLDivElement>(null);
	const viewer = useRef<HTMLDivElement>(null);
	const data = preview.data;
	const documents = useMemo(
		() => explorerDocumentsOf(data?.outline ?? []),
		[data?.outline],
	);
	const nodes = useMemo(() => draftTreeOf(documents), [documents]);
	const orderedPaths = useMemo(() => treeOrderOf(nodes), [nodes]);
	const isSearching = searchText.trim() !== "";
	const shownNodes = useMemo(
		() =>
			isSearching
				? draftTreeOf(documentsMatching(documents, searchText))
				: nodes,
		[documents, isSearching, nodes, searchText],
	);
	const shownDocument = data?.documents[0] ?? null;
	const shownPath = chosenPath ?? shownDocument?.concept_path ?? null;
	const isUnreadByParser =
		data?.outline.find(
			(document) => document.concept_path === shownDocument?.concept_path,
		)?.reads_knowledge_base_parse ?? false;
	const isLoadingDocument =
		preview.isFetching &&
		(preview.isPlaceholderData || shownDocument?.concept_path !== shownPath);
	const position = shownPath === null ? -1 : orderedPaths.indexOf(shownPath);
	const previousPath = steppedPath(orderedPaths, shownPath, -1);
	const nextPath = steppedPath(orderedPaths, shownPath, 1);
	const chunks = shownDocument?.chunks ?? [];
	const overlapLengths = highlightedOverlapLengths(chunks);
	const hasOverlap = overlapLengths.some((length) => length > 0);

	const chunkTops = () => {
		const body = viewer.current;
		if (!body) return [];
		const start = body.getBoundingClientRect().top - body.scrollTop;
		return [...body.querySelectorAll(".preview-chunk")].map(
			(chunk) => chunk.getBoundingClientRect().top - start,
		);
	};
	const followScroll = () => {
		const body = viewer.current;
		if (!body) return;
		const isAtEnd =
			body.scrollTop > 0 &&
			body.scrollTop + body.clientHeight >= body.scrollHeight - 1;
		setCurrentChunk(
			isAtEnd
				? chunks.length - 1
				: chunkAtLine(chunkTops(), body.scrollTop + READING_LINE),
		);
	};
	const showChunk = (position: number) => {
		const top = chunkTops()[position];
		if (top !== undefined)
			viewer.current?.scrollTo({ top, behavior: scrollBehavior() });
	};

	useEffect(() => {
		if (shownPath === null) return;
		const shownRow = tree.current?.querySelector('[aria-current="true"]');
		if (tree.current && shownRow) scrollWithin(tree.current, shownRow);
		viewer.current?.scrollTo({ top: 0 });
		setCurrentChunk(0);
	}, [shownPath]);

	const choose = useCallback(
		(path: string | null) => {
			if (path === null) return;
			setCollapsedPaths((paths) =>
				paths.filter((folder) => !foldersOf(path).includes(folder)),
			);
			onChoose(path);
		},
		[onChoose],
	);
	const toggleFolder = useCallback(
		(path: string, isCollapsed: boolean) =>
			setCollapsedPaths((paths) => toggled(paths, path, isCollapsed)),
		[],
	);

	const step = useRef({ previousPath, nextPath, choose });
	step.current = { previousPath, nextPath, choose };
	// The arrow keys move between documents from anywhere inside the explorer.
	useEffect(() => {
		const element = explorer;
		if (!element) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.target && isTyping(event.target)) return;
			if (event.altKey || event.metaKey || event.ctrlKey) return;
			const { previousPath, nextPath, choose } = step.current;
			const target = PREVIOUS_KEYS.has(event.key)
				? previousPath
				: NEXT_KEYS.has(event.key)
					? nextPath
					: null;
			if (target === null) return;
			event.preventDefault();
			choose(target);
		};
		element.addEventListener("keydown", onKeyDown);
		return () => element.removeEventListener("keydown", onKeyDown);
	}, [explorer]);

	if (preview.isError && !data)
		return (
			<Alert>
				{messageOf(preview.error, "The chunks could not be generated.")}
				<Button
					type="button"
					variant="quiet"
					onClick={() => void preview.refetch()}
				>
					<RefreshIcon size={14} aria-hidden="true" />
					Try again
				</Button>
			</Alert>
		);
	if (!data)
		return (
			<div className="chunk-explorer chunk-explorer-loading">
				<Loader size="block" label="Cutting the documents" />
			</div>
		);
	if (documents.length === 0)
		return (
			<p className="hint">
				This knowledge base has no documents, so there is nothing to cut.
			</p>
		);
	const sizeScale =
		chunkSizeLimit(data.chunking) ??
		Math.max(
			0,
			...(shownDocument?.chunks.map((chunk) => chunk.characters) ?? []),
		);
	return (
		<>
			{countsAreDeferred(data.chunking.chunker) && (
				<Alert tone="notice">{SEMANTIC_PREVIEW_NOTICE}</Alert>
			)}
			<section
				ref={setExplorer}
				className="bundle-explorer chunk-explorer"
				aria-label="Chunk explorer"
			>
				<nav className="bundle-explorer-files" aria-label="Documents">
					<div className="chunk-tree-head">
						<Input
							type="search"
							value={searchText}
							placeholder="Find a document"
							aria-label="Find a document"
							onChange={(event) => setSearchText(event.target.value)}
						/>
						<p className="chunk-tree-columns">
							<span>
								{formatInt(documents.length)}{" "}
								{documents.length === 1 ? "document" : "documents"}
							</span>
							<span>Chunks</span>
						</p>
					</div>
					<div className="bundle-pane-scroll scroll-visible" ref={tree}>
						<ul className="bundle-tree">
							<DocumentTree
								nodes={shownNodes}
								shownPath={shownPath}
								collapsedPaths={isSearching ? NO_PATHS : collapsedPaths}
								onChoose={choose}
								onToggle={toggleFolder}
							/>
						</ul>
						{shownNodes.length === 0 && (
							<p className="hint chunk-tree-empty">
								No document has this text in its path or title.
							</p>
						)}
					</div>
				</nav>
				<section className="bundle-viewer" aria-label="Chunks of the document">
					<div className="bundle-pane-head chunk-explorer-head">
						<div className="chunk-explorer-document">
							{shownPath && <FileBreadcrumb path={uploadedPathOf(shownPath)} />}
							{shownDocument && !isLoadingDocument && (
								<p className="chunk-explorer-facts">
									<span>
										<b>{formatInt(chunks.length)}</b>{" "}
										{chunks.length === 1 ? "chunk" : "chunks"}
									</span>
									<span>
										<b>{formatInt(shownDocument.characters)}</b> characters
									</span>
									{hasOverlap && (
										<span className="chunk-explorer-overlap">
											Shared with the previous chunk
										</span>
									)}
								</p>
							)}
						</div>
						<div className="chunk-explorer-nav">
							<span className="chunk-explorer-position" aria-live="polite">
								Document {formatInt(position + 1)} of{" "}
								{formatInt(orderedPaths.length)}
							</span>
							<IconButton
								icon={ArrowLeftIcon}
								label="Previous document (←)"
								disabled={previousPath === null}
								onClick={() => choose(previousPath)}
							/>
							<IconButton
								icon={ArrowRightIcon}
								label="Next document (→)"
								disabled={nextPath === null}
								onClick={() => choose(nextPath)}
							/>
						</div>
					</div>
					{!isLoadingDocument &&
					chunks.length > 1 &&
					chunks.length <= MAX_MAPPED_CHUNKS ? (
						<ChunkMap
							chunks={chunks}
							overlapLengths={overlapLengths}
							current={currentChunk}
							onChoose={showChunk}
						/>
					) : (
						<div />
					)}
					<div
						className="bundle-viewer-body scroll-visible"
						ref={viewer}
						onScroll={followScroll}
						aria-busy={isLoadingDocument}
					>
						{isLoadingDocument || !shownDocument ? (
							<Loader label="Cutting this document" />
						) : (
							<>
								{isUnreadByParser && parserLabel && (
									<UnreadDocumentNotice parserLabel={parserLabel} />
								)}
								{shownPath !== null &&
								chunks.length === 0 &&
								pathsWithoutText.has(uploadedPathOf(shownPath)) ? (
									<EmptyState
										icon={FileIcon}
										title="This file has no text to cut"
									>
										The text layer found only an image in it. Choose a document
										parser with OCR, such as Docling or a vision model.
									</EmptyState>
								) : (
									<PreviewedChunks chunks={chunks} sizeScale={sizeScale} />
								)}
							</>
						)}
					</div>
					<p className="chunk-explorer-keys">
						<kbd>←</kbd>
						<kbd>→</kbd> move between documents
					</p>
				</section>
			</section>
		</>
	);
}
