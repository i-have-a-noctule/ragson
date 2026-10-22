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
import { useDraftFile } from "../api/knowledge-base-draft-queries";
import { bundleFileSections } from "../model/bundle-file-sections";
import { type DraftTreeNode, draftTreeOf } from "../model/draft-tree";
import type {
	DraftTreeEntry,
	KnowledgeBaseDraft,
} from "../model/knowledge-base-draft-types";

const ROOT_INDEX_PATH = "index.md";

const LAYOUT_LABELS: Record<
	NonNullable<KnowledgeBaseDraft["layout"]>,
	string
> = {
	topic_clusters: "Grouped by topic across documents",
	heading_tree: "Grouped by document headings",
	agent_folders: "Folders and titles written by the agent",
};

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

function FileContent({
	knowledgeBaseId,
	filePath,
}: {
	knowledgeBaseId: string;
	filePath: string;
}) {
	const file = useDraftFile(knowledgeBaseId, filePath);
	if (file.isPending)
		return (
			<div className="bundle-viewer-body scroll-visible" aria-busy="true">
				<span className="skeleton skeleton-node" />
			</div>
		);
	if (file.isError)
		return (
			<div className="bundle-viewer-body scroll-visible">
				<Alert>{messageOf(file.error, "Could not load this file.")}</Alert>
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

type DraftPreviewProps = Pick<
	KnowledgeBaseDraft,
	"knowledge_base_id" | "tree" | "layout"
>;

export function DraftPreview({
	knowledge_base_id: knowledgeBaseId,
	tree,
	layout,
}: DraftPreviewProps) {
	const [selectedPath, setSelectedPath] = useState(ROOT_INDEX_PATH);
	const [collapsedPaths, setCollapsedPaths] = useState<string[]>([]);
	const conceptCount = tree.filter((entry) => entry.kind === "concept").length;
	const selectedEntry = tree.find((entry) => entry.path === selectedPath);
	return (
		<section className="block" aria-labelledby="draft-preview-title">
			<div className="block-head">
				<h2 className="panel-title" id="draft-preview-title">
					Generated bundle
				</h2>
				<p className="hint">
					{conceptCount === 1 ? "1 concept" : `${conceptCount} concepts`}
					{layout && `. ${LAYOUT_LABELS[layout]}.`}
				</p>
			</div>
			<div className="bundle-explorer">
				<nav className="bundle-explorer-files" aria-label="Bundle files">
					<p className="bundle-pane-head">
						<span>Files</span>
						<span className="bundle-tree-count">{formatInt(tree.length)}</span>
					</p>
					<div className="bundle-pane-scroll scroll-visible">
						<ul className="bundle-tree">
							<TreeLevel
								nodes={draftTreeOf(tree)}
								selectedPath={selectedPath}
								collapsedPaths={collapsedPaths}
								onSelect={setSelectedPath}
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
					<FileContent
						knowledgeBaseId={knowledgeBaseId}
						filePath={selectedPath}
					/>
				</section>
			</div>
		</section>
	);
}
