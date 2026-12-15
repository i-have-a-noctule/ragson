import { Link } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	DocumentIcon,
	FolderOpenIcon,
	HistoryIcon,
	PlusIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Section } from "@/shared/ui/Section";
import {
	knowledgeBaseOriginalUrl,
	useKnowledgeBaseFile,
	useKnowledgeBaseFiles,
	useKnowledgeBaseStatus,
} from "../api/knowledge-base-queries";
import { DEFAULT_EMBEDDING } from "../model/default-embedding";
import {
	bundleFileCounts,
	openingBundlePath,
	shownBundlePath,
} from "../model/draft-tree";
import { describeIngestionReport } from "../model/ingestion-summary";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";
import { BenchmarkAttribution } from "./BenchmarkAttribution";
import { BundleBrowser } from "./BundleBrowser";
import { KnowledgeBaseFileRoutes } from "./KnowledgeBaseFileRoutes";

const SOURCE_NOTES: Record<KnowledgeBaseInfo["origin"], string> = {
	uploaded:
		"Your files are kept exactly as uploaded. New files get a metadata file and a parse, and every index of this knowledge base reads them.",
	imported:
		"These documents came in as an OKF bundle. Import a newer bundle as a new knowledge base to replace them.",
	built_in:
		"These documents ship with the server and are ingested again on startup.",
	benchmark:
		"These documents are an official public benchmark, installed as published. Its index is yours to build.",
};

function AddDocumentsLink({ knowledgeBaseId }: { knowledgeBaseId: string }) {
	return (
		<Button asChild variant="secondary">
			<Link to="/knowledge-bases/new" search={{ knowledgeBaseId }}>
				<PlusIcon size={14} aria-hidden="true" />
				Add documents
			</Link>
		</Button>
	);
}

function BundleFiles({ knowledgeBaseId }: { knowledgeBaseId: string }) {
	const files = useKnowledgeBaseFiles(knowledgeBaseId);
	const [chosenPath, setChosenPath] = useState<string | null>(null);
	const entries = files.data ?? [];
	const selectedPath = shownBundlePath(
		entries,
		chosenPath ?? openingBundlePath(entries),
	);
	const counts = bundleFileCounts(entries);
	const file = useKnowledgeBaseFile(knowledgeBaseId, selectedPath);
	if (files.isPending) return <Loader label="Loading files" />;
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
		return <p className="hint">This knowledge base has no files.</p>;
	return (
		<BundleBrowser
			entries={entries}
			selectedPath={selectedPath}
			onSelect={setChosenPath}
			file={file}
			originalUrlOf={(path) => knowledgeBaseOriginalUrl(knowledgeBaseId, path)}
			countLabel={`${formatInt(counts.documents)} ${counts.documents === 1 ? "document" : "documents"} · ${formatInt(counts.generated)} generated`}
		/>
	);
}

function LastIngestion({ knowledgeBaseId }: { knowledgeBaseId: string }) {
	const status = useKnowledgeBaseStatus(knowledgeBaseId, DEFAULT_EMBEDDING);
	if (status.isPending) return <Loader label="Loading files" />;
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

/** The default tab of a knowledge base: its published OKF files, and the way to add more. */
export function KnowledgeBaseFilesTab({
	knowledgeBase,
}: {
	knowledgeBase: KnowledgeBaseInfo;
}) {
	const canAddDocuments = knowledgeBase.origin === "uploaded";
	if (knowledgeBase.documents === 0)
		return (
			<EmptyState
				icon={DocumentIcon}
				title="No documents yet"
				action={
					canAddDocuments && (
						<AddDocumentsLink knowledgeBaseId={knowledgeBase.id} />
					)
				}
			>
				{SOURCE_NOTES[knowledgeBase.origin]}
			</EmptyState>
		);
	return (
		<div className="section-stack">
			<Section
				icon={FolderOpenIcon}
				title="Files"
				titleId="knowledge-base-files-title"
				aside={
					canAddDocuments && (
						<AddDocumentsLink knowledgeBaseId={knowledgeBase.id} />
					)
				}
			>
				<p className="hint">{SOURCE_NOTES[knowledgeBase.origin]}</p>
				<BenchmarkAttribution knowledgeBaseId={knowledgeBase.id} />
				<BundleFiles knowledgeBaseId={knowledgeBase.id} />
				<KnowledgeBaseFileRoutes knowledgeBase={knowledgeBase} />
			</Section>
			<Section
				icon={HistoryIcon}
				title="Last ingestion"
				titleId="knowledge-base-ingestion-title"
			>
				<LastIngestion knowledgeBaseId={knowledgeBase.id} />
			</Section>
		</div>
	);
}
