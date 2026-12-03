import type { UseQueryResult } from "@tanstack/react-query";
import {
	ChevronRight,
	FileText,
	Folder,
	FolderOpen,
	ListTree,
	ScrollText,
} from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { toggled } from "@/shared/lib/set-membership";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { bundleFileSections } from "../model/bundle-file-sections";
import { type DraftTreeNode, draftTreeOf } from "../model/draft-tree";
import type {
	DraftFileContent,
	DraftTreeEntry,
} from "../model/knowledge-base-draft-types";

const FILE_ICONS: Record<DraftTreeEntry["kind"], typeof FileText> = {
	concept: FileText,
	index: ListTree,
	log: ScrollText,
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
			const FolderIcon = isCollapsed ? Folder : FolderOpen;
			return (
				<li key={`folder:${node.path}`} className="bundle-tree-branch">
					<button
						type="button"
						className="bundle-tree-folder"
						aria-expanded={!isCollapsed}
						onClick={() => onToggle(node.path, !isCollapsed)}
					>
						<ChevronRight className="bundle-tree-chevron" aria-hidden="true" />
						<FolderIcon className="bundle-tree-icon" aria-hidden="true" />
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
		const FileIcon = FILE_ICONS[node.entry.kind];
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
					<FileIcon className="bundle-tree-icon" aria-hidden="true" />
					<span className="bundle-tree-name">{node.entry.title}</span>
					{node.entry.concept_type && (
						<span className="bundle-tree-type">{node.entry.concept_type}</span>
					)}
				</button>
			</li>
		);
	});
}

function FileContent({ file }: { file: UseQueryResult<DraftFileContent> }) {
	if (file.isPending)
		return (
			<div className="bundle-viewer-body scroll-visible" aria-busy="true">
				<span className="skeleton skeleton-node" />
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

function FileBreadcrumb({ path }: { path: string }) {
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
}

export function BundleBrowser({
	entries,
	selectedPath,
	onSelect,
	file,
}: BundleBrowserProps) {
	const [collapsedPaths, setCollapsedPaths] = useState<string[]>([]);
	const selectedEntry = entries.find((entry) => entry.path === selectedPath);
	return (
		<div className="bundle-explorer">
			<nav className="bundle-explorer-files" aria-label="Bundle files">
				<p className="bundle-pane-head">
					<span>Files</span>
					<span className="bundle-tree-count">{formatInt(entries.length)}</span>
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
							{formatInt(selectedEntry.characters)} characters
						</span>
					)}
				</div>
				<FileContent file={file} />
			</section>
		</div>
	);
}
