import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { useDraftFile } from "../api/knowledge-base-draft-queries";
import { type DraftTreeNode, draftTreeOf } from "../model/draft-tree";
import type { KnowledgeBaseDraft } from "../model/knowledge-base-draft-types";

const ROOT_INDEX_PATH = "index.md";

const LAYOUT_LABELS: Record<
	NonNullable<KnowledgeBaseDraft["layout"]>,
	string
> = {
	topic_clusters: "Grouped by topic across documents",
	heading_tree: "Grouped by document headings",
};

interface TreeProps {
	nodes: readonly DraftTreeNode[];
	selectedPath: string;
	onSelect: (path: string) => void;
}

function TreeLevel({ nodes, selectedPath, onSelect }: TreeProps) {
	return nodes.map((node) =>
		node.kind === "folder" ? (
			<li key={`folder:${node.path}`}>
				<span className="draft-tree-folder">{node.name}/</span>
				<ul>
					<TreeLevel
						nodes={node.children}
						selectedPath={selectedPath}
						onSelect={onSelect}
					/>
				</ul>
			</li>
		) : (
			<li key={node.entry.path}>
				<button
					type="button"
					className="draft-tree-file"
					aria-current={node.entry.path === selectedPath || undefined}
					title={node.entry.path}
					onClick={() => onSelect(node.entry.path)}
				>
					<span className="draft-tree-file-title">{node.entry.title}</span>
					<span className="index-chip">
						{node.entry.concept_type ?? node.entry.kind}
					</span>
				</button>
			</li>
		),
	);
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
		return <span className="skeleton skeleton-node" aria-busy="true" />;
	if (file.isError)
		return <Alert>{messageOf(file.error, "Could not load this file.")}</Alert>;
	return <pre className="draft-file-content">{file.data.content}</pre>;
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
	const conceptCount = tree.filter((entry) => entry.kind === "concept").length;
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
			<div className="draft-preview">
				<nav aria-label="Bundle files">
					<ul className="draft-tree">
						<TreeLevel
							nodes={draftTreeOf(tree)}
							selectedPath={selectedPath}
							onSelect={setSelectedPath}
						/>
					</ul>
				</nav>
				<FileContent
					knowledgeBaseId={knowledgeBaseId}
					filePath={selectedPath}
				/>
			</div>
		</section>
	);
}
