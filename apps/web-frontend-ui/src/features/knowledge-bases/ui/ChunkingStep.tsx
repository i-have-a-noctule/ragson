import { useQuery } from "@tanstack/react-query";
import { ArrowRight, LayoutGrid } from "lucide-react";
import { type SyntheticEvent, useId, useState } from "react";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { StepBar } from "@/shared/ui/StepBar";
import { chunkerCatalogQueryOptions } from "../api/knowledge-base-queries";
import {
	chunkerParametersOf,
	type ParameterDrafts,
	readChunkingDraft,
} from "../model/chunking-draft";
import type { TabularStrategy } from "../model/knowledge-base-draft-types";
import type {
	ChunkerName,
	ChunkingConfig,
} from "../model/knowledge-base-types";
import { chunkingReadiness } from "../model/step-readiness";
import { TABULAR_STRATEGY_COPY } from "../model/tabular-strategy";
import { ChunkingPreviewDrawer } from "./ChunkingPreviewDrawer";
import {
	ChunkingStrategyFields,
	parametersFailureOf,
} from "./ChunkingStrategyFields";
import { ReadinessHint } from "./ReadinessHint";

// Every OKF concept is already a titled Markdown document, so its headings are the natural cuts.
const RECOMMENDED_CHUNKER: ChunkerName = "markdown_headings";

interface ChunkingStepProps {
	knowledgeBaseId: string;
	documentCount: number | undefined;
	/** How its tables were handled, or null when it has none. */
	tableHandling: TabularStrategy | null;
	onConfirm: (chunking: ChunkingConfig) => void;
}

export function ChunkingStep({
	knowledgeBaseId,
	documentCount,
	tableHandling,
	onConfirm,
}: ChunkingStepProps) {
	const [chunker, setChunker] = useState<ChunkerName>(RECOMMENDED_CHUNKER);
	const [drafts, setDrafts] = useState<ParameterDrafts>({});
	const readinessHintId = useId();
	const [includeBreadcrumb, setIncludeBreadcrumb] = useState(false);
	const chunkerCatalog = useQuery(chunkerCatalogQueryOptions());
	const parameters = chunkerParametersOf(chunkerCatalog.data, chunker);
	const draft = readChunkingDraft(
		chunker,
		parameters,
		drafts,
		includeBreadcrumb,
	);
	const readiness = chunkingReadiness(draft);
	const invalidKey = draft.ok ? null : draft.invalidKey;

	const submit = (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (draft.ok) onConfirm(draft.chunking);
	};

	return (
		<form
			className="index-form"
			noValidate
			aria-labelledby="chunking-step-title"
			onSubmit={submit}
		>
			<StepBar
				heading={
					<h2 className="panel-title" id="chunking-step-title">
						<LayoutGrid className="title-icon" aria-hidden="true" />
						How should each concept be split for search?
					</h2>
				}
				actions={
					<>
						<ChunkingPreviewDrawer
							knowledgeBaseId={knowledgeBaseId}
							documentCount={documentCount}
							chunking={draft.ok ? draft.chunking : null}
							embedding={null}
						/>
						<ReadinessHint id={readinessHintId} readiness={readiness} />
						<Button
							type="submit"
							variant="primary"
							disabled={!readiness.ready}
							aria-describedby={readiness.ready ? undefined : readinessHintId}
						>
							<ArrowRight size={14} aria-hidden="true" />
							Continue to the index
						</Button>
					</>
				}
			/>
			<p className="hint">
				Each OKF concept is one Markdown file. The chunker decides how much of a
				concept one search result holds. Preview every chunk runs on the
				published concepts. You can build more indexes with other chunkers
				later.
			</p>
			{tableHandling && (
				<Alert tone="notice" announces={false}>
					{TABULAR_STRATEGY_COPY[tableHandling].chunkingNote}
				</Alert>
			)}
			<ChunkingStrategyFields
				chunker={chunker}
				parameters={parameters}
				parametersFailure={parametersFailureOf(chunkerCatalog.error)}
				onRetryParameters={() => void chunkerCatalog.refetch()}
				drafts={drafts}
				includeBreadcrumb={includeBreadcrumb}
				invalidKey={invalidKey}
				recommendedChunker={RECOMMENDED_CHUNKER}
				recommendationLabel="Recommended for OKF bundles"
				onChunkerChange={(nextChunker) => {
					setChunker(nextChunker);
					setDrafts({});
				}}
				onDraftChange={(key, value) => setDrafts({ ...drafts, [key]: value })}
				onIncludeBreadcrumbChange={setIncludeBreadcrumb}
			/>
		</form>
	);
}
