import { useState } from "react";
import { FolderTreeIcon } from "@/shared/ui/icons";
import { useDraftFile } from "../api/knowledge-base-draft-queries";
import { draftOriginalUrl } from "../api/knowledge-base-queries";
import { ROOT_INDEX_PATH } from "../model/draft-tree";
import type { KnowledgeBaseDraft } from "../model/knowledge-base-draft-types";
import { BundleBrowser } from "./BundleBrowser";

const LAYOUT_LABELS: Record<
	NonNullable<KnowledgeBaseDraft["layout"]>,
	string
> = {
	topic_clusters: "Folders grouped by topic",
	flat: "Every file at the top level",
	agent_folders: "Folders and metadata written by the agent",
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
	const fileCount = tree.filter((entry) => entry.kind === "asset").length;
	return (
		<section className="block" aria-labelledby="draft-preview-title">
			<div className="block-head">
				<h2 className="panel-title" id="draft-preview-title">
					<FolderTreeIcon className="title-icon" aria-hidden="true" />
					Generated bundle
				</h2>
				<p className="hint">
					{fileCount === 1 ? "1 file" : `${fileCount} files`} kept as uploaded
					{layout && `. ${LAYOUT_LABELS[layout]}.`}
				</p>
			</div>
			<BundleBrowser
				entries={tree}
				selectedPath={selectedPath}
				onSelect={setSelectedPath}
				file={file}
				originalUrlOf={(path) => draftOriginalUrl(knowledgeBaseId, path)}
			/>
		</section>
	);
}
