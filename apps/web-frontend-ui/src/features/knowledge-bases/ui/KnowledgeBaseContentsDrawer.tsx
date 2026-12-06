import { Eye } from "lucide-react";
import { Fragment, useState } from "react";
import { useSettledEmbeddingSelection } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import {
	useKnowledgeBaseFile,
	useKnowledgeBaseFiles,
	useKnowledgeBaseStatus,
} from "../api/knowledge-base-queries";
import { ROOT_INDEX_PATH, shownBundlePath } from "../model/draft-tree";
import { describeIngestionReport } from "../model/ingestion-summary";
import { displayNameOf } from "../model/knowledge-base-details";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";
import { BundleBrowser } from "./BundleBrowser";

function IngestionFacts({ knowledgeBaseId }: { knowledgeBaseId: string }) {
	const status = useKnowledgeBaseStatus(
		knowledgeBaseId,
		useSettledEmbeddingSelection(),
	);
	if (status.isPending) return <span className="skeleton skeleton-node" />;
	if (status.isError)
		return (
			<Alert>
				<span>
					{messageOf(status.error, "Could not load the last ingestion.")}
				</span>
				<Button
					type="button"
					variant="quiet"
					onClick={() => void status.refetch()}
				>
					Try again
				</Button>
			</Alert>
		);
	if (!status.data.last_report) return <p className="hint">Not indexed yet.</p>;
	return (
		<dl className="knowledge-base-facts" aria-label="Last ingestion">
			{describeIngestionReport(status.data.last_report).map((fact) => (
				<Fragment key={fact.label}>
					<dt>{fact.label}</dt>
					<dd>{fact.value}</dd>
				</Fragment>
			))}
		</dl>
	);
}

function KnowledgeBaseFiles({ knowledgeBaseId }: { knowledgeBaseId: string }) {
	const files = useKnowledgeBaseFiles(knowledgeBaseId);
	const [chosenPath, setChosenPath] = useState(ROOT_INDEX_PATH);
	const entries = files.data ?? [];
	const selectedPath = shownBundlePath(entries, chosenPath);
	const file = useKnowledgeBaseFile(knowledgeBaseId, selectedPath);
	if (files.isPending) return <span className="skeleton skeleton-node" />;
	if (files.isError)
		return (
			<Alert>
				<span>
					{messageOf(files.error, "Could not load the bundle files.")}
				</span>
				<Button
					type="button"
					variant="quiet"
					onClick={() => void files.refetch()}
				>
					Try again
				</Button>
			</Alert>
		);
	if (selectedPath === null)
		return <p className="hint">This knowledge base has no markdown files.</p>;
	return (
		<BundleBrowser
			entries={entries}
			selectedPath={selectedPath}
			onSelect={setChosenPath}
			file={file}
		/>
	);
}

export function KnowledgeBaseContentsDrawer({
	knowledgeBase,
}: {
	knowledgeBase: KnowledgeBaseInfo;
}) {
	const [isOpen, setIsOpen] = useState(false);
	return (
		<>
			<Button
				type="button"
				variant="text"
				aria-haspopup="dialog"
				onClick={() => setIsOpen(true)}
			>
				<Eye size={14} aria-hidden="true" />
				Browse files
			</Button>
			<SideDrawer
				isOpen={isOpen}
				title={displayNameOf(knowledgeBase)}
				description="The published OKF bundle and its last ingestion."
				back={{
					label: `${displayNameOf(knowledgeBase)} details`,
					onBack: () => setIsOpen(false),
				}}
				onClose={() => setIsOpen(false)}
			>
				<IngestionFacts knowledgeBaseId={knowledgeBase.id} />
				<KnowledgeBaseFiles knowledgeBaseId={knowledgeBase.id} />
			</SideDrawer>
		</>
	);
}
