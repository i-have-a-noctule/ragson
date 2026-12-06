import { FolderTree } from "lucide-react";
import { useState } from "react";
import { useDraftFile } from "../api/knowledge-base-draft-queries";
import { ROOT_INDEX_PATH } from "../model/draft-tree";
import type { KnowledgeBaseDraft } from "../model/knowledge-base-draft-types";
import { BundleBrowser } from "./BundleBrowser";

const LAYOUT_LABELS: Record<
	NonNullable<KnowledgeBaseDraft["layout"]>,
	string
> = {
	topic_clusters: "Grouped by topic across documents",
	heading_tree: "Grouped by document headings",
	agent_folders: "Folders and titles written by the agent",
	table_profiles: "One profile for each table",
};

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
	const file = useDraftFile(knowledgeBaseId, selectedPath);
	const conceptCount = tree.filter((entry) => entry.kind === "concept").length;
	return (
		<section className="block" aria-labelledby="draft-preview-title">
			<div className="block-head">
				<h2 className="panel-title" id="draft-preview-title">
					<FolderTree className="title-icon" aria-hidden="true" />
					Generated bundle
				</h2>
				<p className="hint">
					{conceptCount === 1 ? "1 concept" : `${conceptCount} concepts`}
					{layout && `. ${LAYOUT_LABELS[layout]}.`}
				</p>
			</div>
			<BundleBrowser
				entries={tree}
				selectedPath={selectedPath}
				onSelect={setSelectedPath}
				file={file}
			/>
		</section>
	);
}
