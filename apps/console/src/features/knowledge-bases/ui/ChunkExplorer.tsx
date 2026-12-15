import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { toggled } from "@/shared/lib/set-membership";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/IconButton";
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	ChevronRightIcon,
	DocumentIcon,
	FolderIcon,
	FolderOpenIcon,
	RefreshIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import {
	type ExplorerDocument,
	explorerDocumentsOf,
	foldersOf,
	steppedPath,
	treeOrderOf,
} from "../model/chunk-explorer";
import { chunkSizeLimit } from "../model/chunking-preview";
import { type DraftTreeNode, draftTreeOf } from "../model/draft-tree";
import type { ChunkingPreview } from "../model/knowledge-base-types";
import { FileBreadcrumb } from "./BundleBrowser";
import { PreviewedDocument } from "./ChunkingPreview";
import { UnreadDocumentNotice } from "./DocumentParserField";

const PREVIOUS_KEYS = new Set(["ArrowLeft", "ArrowUp"]);
const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown"]);

interface DocumentTreeProps {
	nodes: readonly DraftTreeNode<ExplorerDocument>[];
	shownPath: string | null;
	collapsedPaths: readonly string[];
	onChoose: (path: string) => void;
	onToggle: (path: string, isCollapsed: boolean) => void;
}

function DocumentTree({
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
						<span className="bundle-tree-name">{node.name}</span>
						<span className="bundle-tree-count">
							{formatInt(node.fileCount)}
						</span>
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
					<span className="bundle-tree-name">{entry.title}</span>
					{entry.chunks !== null && (
						<span
							className="bundle-tree-count"
							title={`${formatInt(entry.chunks)} ${entry.chunks === 1 ? "chunk" : "chunks"}`}
						>
							{formatInt(entry.chunks)}
						</span>
					)}
				</button>
			</li>
		);
	});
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
}

/** Every document of the knowledge base in its tree, beside the chunks of the open one. */
export function ChunkExplorer({
	preview,
	chosenPath,
	onChoose,
	parserLabel = null,
}: ChunkExplorerProps) {
	const [collapsedPaths, setCollapsedPaths] = useState<string[]>([]);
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

	useEffect(() => {
		if (shownPath === null) return;
		tree.current
			?.querySelector('[aria-current="true"]')
			?.scrollIntoView({ block: "nearest" });
		viewer.current?.scrollTo({ top: 0 });
	}, [shownPath]);

	const choose = (path: string | null) => {
		if (path === null) return;
		setCollapsedPaths((paths) =>
			paths.filter((folder) => !foldersOf(path).includes(folder)),
		);
		onChoose(path);
	};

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
		<section
			ref={setExplorer}
			className="bundle-explorer chunk-explorer"
			aria-label="Chunk explorer"
		>
			<nav className="bundle-explorer-files" aria-label="Documents">
				<p className="bundle-pane-head">
					<span>Documents</span>
					<span className="bundle-tree-count">
						{formatInt(documents.length)}
					</span>
				</p>
				<div className="bundle-pane-scroll scroll-visible" ref={tree}>
					<ul className="bundle-tree">
						<DocumentTree
							nodes={nodes}
							shownPath={shownPath}
							collapsedPaths={collapsedPaths}
							onChoose={choose}
							onToggle={(path, isCollapsed) =>
								setCollapsedPaths(toggled(collapsedPaths, path, isCollapsed))
							}
						/>
					</ul>
				</div>
			</nav>
			<section className="bundle-viewer" aria-label="Chunks of the document">
				<div className="bundle-pane-head chunk-explorer-head">
					{shownPath && <FileBreadcrumb path={shownPath} />}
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
				<div
					className="bundle-viewer-body scroll-visible"
					ref={viewer}
					aria-busy={isLoadingDocument}
				>
					{isLoadingDocument || !shownDocument ? (
						<Loader label="Cutting this document" />
					) : (
						<>
							{isUnreadByParser && parserLabel && (
								<UnreadDocumentNotice parserLabel={parserLabel} />
							)}
							<PreviewedDocument
								previewedDocument={shownDocument}
								sizeScale={sizeScale}
							/>
						</>
					)}
				</div>
				<p className="chunk-explorer-keys">
					<kbd>←</kbd>
					<kbd>→</kbd> move between documents
				</p>
			</section>
		</section>
	);
}
