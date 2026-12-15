import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { toggled } from "@/shared/lib/set-membership";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	ChevronRightIcon,
	DocumentIcon,
	DownloadIcon,
	FileIcon,
	FolderIcon,
	FolderOpenIcon,
	ListTreeIcon,
	ScrollTextIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Markdown } from "@/shared/ui/Markdown";
import { assetFileView } from "../model/asset-file-view";
import { bundleFileSections } from "../model/bundle-file-sections";
import { type DraftTreeNode, draftTreeOf } from "../model/draft-tree";
import type {
	DraftFileContent,
	DraftTreeEntry,
} from "../model/knowledge-base-draft-types";
import { fileSizeLabel } from "../model/upload-limits";

const FILE_ICONS: Record<DraftTreeEntry["kind"], typeof DocumentIcon> = {
	asset: FileIcon,
	concept: DocumentIcon,
	index: ListTreeIcon,
	log: ScrollTextIcon,
};

interface TreeProps {
	nodes: readonly DraftTreeNode[];
	selectedPath: string;
	collapsedPaths: readonly string[];
	onSelect: (path: string) => void;
	onToggle: (path: string, isCollapsed: boolean) => void;
}

function TreeLevel({
	nodes,
	selectedPath,
	collapsedPaths,
	onSelect,
	onToggle,
}: TreeProps) {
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
							<TreeLevel
								nodes={node.children}
								selectedPath={selectedPath}
								collapsedPaths={collapsedPaths}
								onSelect={onSelect}
								onToggle={onToggle}
							/>
						</ul>
					)}
				</li>
			);
		}
		const EntryIcon = FILE_ICONS[node.entry.kind];
		return (
			<li key={node.entry.path}>
				<button
					type="button"
					className="bundle-tree-file"
					data-kind={node.entry.kind}
					aria-current={node.entry.path === selectedPath || undefined}
					title={node.entry.path}
					onClick={() => onSelect(node.entry.path)}
				>
					<EntryIcon className="bundle-tree-icon" aria-hidden="true" />
					<span className="bundle-tree-name">
						{node.entry.kind === "asset" ? node.name : node.entry.title}
					</span>
					{node.entry.concept_type && (
						<span className="bundle-tree-type">{node.entry.concept_type}</span>
					)}
				</button>
			</li>
		);
	});
}

interface AssetContentProps {
	content: DraftFileContent;
	entry: DraftTreeEntry;
	originalUrl: string;
	onSelect: (path: string) => void;
}

function AssetContent({
	content,
	entry,
	originalUrl,
	onSelect,
}: AssetContentProps) {
	const view = assetFileView(content, entry);
	return (
		<div className="bundle-viewer-body scroll-visible">
			<div className="bundle-asset-head">
				<h3 className="bundle-asset-title">{view.title}</h3>
				<Button asChild variant="text">
					<a href={originalUrl} download>
						<DownloadIcon size={14} aria-hidden="true" />
						Download original
					</a>
				</Button>
			</div>
			{view.description && <p className="hint">{view.description}</p>}
			<dl className="bundle-frontmatter" aria-label="Facts">
				{view.facts.map((fact) => (
					<div key={fact.label} className="bundle-frontmatter-field">
						<dt>{fact.label}</dt>
						<dd>{fact.value}</dd>
					</div>
				))}
			</dl>
			{view.summary && (
				<Markdown className="bundle-asset-summary" text={view.summary} />
			)}
			{view.related.length > 0 && (
				<ul className="bundle-asset-related" aria-label="Related files">
					{view.related.map((related) => (
						<li key={related.path}>
							<Button
								type="button"
								variant="text"
								onClick={() => onSelect(related.path)}
							>
								<DocumentIcon size={14} aria-hidden="true" />
								{related.title}
							</Button>
						</li>
					))}
				</ul>
			)}
			<h4 className="bundle-asset-preview-title">Preview</h4>
			{content.preview ? (
				<Markdown className="bundle-asset-preview" text={content.preview} />
			) : (
				<p className="hint">
					This file has no text preview. It is kept, but no index reads it.
				</p>
			)}
		</div>
	);
}

interface FileContentProps {
	file: UseQueryResult<DraftFileContent>;
	entry: DraftTreeEntry | undefined;
	originalUrlOf: (path: string) => string;
	onSelect: (path: string) => void;
}

function FileContent({
	file,
	entry,
	originalUrlOf,
	onSelect,
}: FileContentProps) {
	if (file.isPending)
		return (
			<div className="bundle-viewer-body scroll-visible" aria-busy="true">
				<Loader label="Loading files" />
			</div>
		);
	if (file.isError)
		return (
			<div className="bundle-viewer-body scroll-visible">
				<Alert>
					{messageOf(file.error, "Could not load this file.")}
					<Button
						type="button"
						variant="quiet"
						onClick={() => void file.refetch()}
					>
						Try again
					</Button>
				</Alert>
			</div>
		);
	if (entry?.kind === "asset")
		return (
			<AssetContent
				content={file.data}
				entry={entry}
				originalUrl={originalUrlOf(entry.path)}
				onSelect={onSelect}
			/>
		);
	const { frontmatter, body } = bundleFileSections(file.data.content);
	return (
		<div className="bundle-viewer-body scroll-visible">
			{frontmatter.length > 0 && (
				<dl className="bundle-frontmatter" aria-label="Frontmatter">
					{frontmatter.map((field) => (
						<div key={field.key} className="bundle-frontmatter-field">
							<dt>{field.key}</dt>
							<dd>{field.value}</dd>
						</div>
					))}
				</dl>
			)}
			<pre className="bundle-file-text">{body}</pre>
		</div>
	);
}

export function FileBreadcrumb({ path }: { path: string }) {
	const segments = path.split("/");
	const fileName = segments.pop();
	return (
		<p className="bundle-viewer-path">
			{segments.map((segment, depth) => (
				<span
					key={segments.slice(0, depth + 1).join("/")}
					className="bundle-viewer-folder"
				>
					{segment}/
				</span>
			))}
			<span className="bundle-viewer-file">{fileName}</span>
		</p>
	);
}

interface BundleBrowserProps {
	entries: readonly DraftTreeEntry[];
	selectedPath: string;
	onSelect: (path: string) => void;
	file: UseQueryResult<DraftFileContent>;
	/** The download link of an original: of the draft or of the published knowledge base. */
	originalUrlOf: (path: string) => string;
	/** What the file count holds, for example "15 documents · 7 generated". Defaults to the count. */
	countLabel?: string;
}

export function BundleBrowser({
	entries,
	countLabel,
	selectedPath,
	onSelect,
	file,
	originalUrlOf,
}: BundleBrowserProps) {
	const [collapsedPaths, setCollapsedPaths] = useState<string[]>([]);
	const selectedEntry = entries.find((entry) => entry.path === selectedPath);
	return (
		<div className="bundle-explorer">
			<nav className="bundle-explorer-files" aria-label="Bundle files">
				<p className="bundle-pane-head">
					<span>
						{countLabel ? `${formatInt(entries.length)} files` : "Files"}
					</span>
					<span className="bundle-tree-count">
						{countLabel ?? formatInt(entries.length)}
					</span>
				</p>
				<div className="bundle-pane-scroll scroll-visible">
					<ul className="bundle-tree">
						<TreeLevel
							nodes={draftTreeOf(entries)}
							selectedPath={selectedPath}
							collapsedPaths={collapsedPaths}
							onSelect={onSelect}
							onToggle={(path, isCollapsed) =>
								setCollapsedPaths(toggled(collapsedPaths, path, isCollapsed))
							}
						/>
					</ul>
				</div>
			</nav>
			<section className="bundle-viewer" aria-label={`File ${selectedPath}`}>
				<div className="bundle-pane-head">
					<FileBreadcrumb path={selectedPath} />
					{selectedEntry && (
						<span className="bundle-tree-count">
							{selectedEntry.kind === "asset" &&
							selectedEntry.size_bytes != null
								? fileSizeLabel(selectedEntry.size_bytes)
								: `${formatInt(selectedEntry.characters)} characters`}
						</span>
					)}
				</div>
				<FileContent
					file={file}
					entry={selectedEntry}
					originalUrlOf={originalUrlOf}
					onSelect={onSelect}
				/>
			</section>
		</div>
	);
}
