import { useQuery } from "@tanstack/react-query";
import { type SyntheticEvent, useId, useState } from "react";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon, LayoutGridIcon } from "@/shared/ui/icons";
import { StepBar } from "@/shared/ui/StepBar";
import { useContextCalls } from "../api/chunk-context-queries";
import { useFileHandling } from "../api/knowledge-base-draft-queries";
import {
	chunkerCatalogQueryOptions,
	useHoldsSpreadsheet,
} from "../api/knowledge-base-queries";
import { chunkContextReadiness } from "../model/chunk-context";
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
import { chunkingReadiness, firstUnready } from "../model/step-readiness";
import { DEFAULT_TABULAR_STRATEGY } from "../model/tabular-strategy";
import { ChunkContextField } from "./ChunkContextField";
import { ChunkingPreviewDrawer } from "./ChunkingPreviewDrawer";
import {
	ChunkingStrategyFields,
	parametersFailureOf,
} from "./ChunkingStrategyFields";
import { CreationStepHeading } from "./CreationStepHeading";
import { ReadinessHint } from "./ReadinessHint";
import { TabularStrategyField } from "./TabularStrategyField";
import { useChunkContextChoice, useContextModel } from "./useChunkContext";

// Every OKF concept is already a titled Markdown document, so its headings are the natural cuts.
const RECOMMENDED_CHUNKER: ChunkerName = "markdown_headings";

interface ChunkingStepProps {
	knowledgeBaseId: string;
	documentCount: number | undefined;
	onConfirm: (chunking: ChunkingConfig) => void;
}

export function ChunkingStep({
	knowledgeBaseId,
	documentCount,
	onConfirm,
}: ChunkingStepProps) {
	const [chunker, setChunker] = useState<ChunkerName>(RECOMMENDED_CHUNKER);
	const [drafts, setDrafts] = useState<ParameterDrafts>({});
	const readinessHintId = useId();
	const [includeBreadcrumb, setIncludeBreadcrumb] = useState(false);
	const hasSpreadsheet = useHoldsSpreadsheet(knowledgeBaseId);
	const [chosenTabularStrategy, setChosenTabularStrategy] =
		useState<TabularStrategy | null>(null);
	const serverDefaultStrategy =
		useFileHandling().data?.default_tabular_strategy;
	const tabularStrategy =
		chosenTabularStrategy ?? serverDefaultStrategy ?? DEFAULT_TABULAR_STRATEGY;
	// The embedding model comes in the next step, so late chunking is checked with the default one.
	const chunkContext = useChunkContextChoice(null);
	const contextModel = useContextModel();
	const chunkerCatalog = useQuery(chunkerCatalogQueryOptions());
	const parameters = chunkerParametersOf(chunkerCatalog.data, chunker);
	const draft = readChunkingDraft(
		chunker,
		parameters,
		drafts,
		includeBreadcrumb,
		hasSpreadsheet ? tabularStrategy : DEFAULT_TABULAR_STRATEGY,
		chunkContext.mode,
	);
	const contextCalls = useContextCalls(
		knowledgeBaseId,
		documentCount,
		draft.ok ? draft.chunking : null,
	);
	const readiness = firstUnready(
		chunkingReadiness(draft),
		chunkContextReadiness(chunkContext.mode, contextModel, contextCalls),
	);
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
					<CreationStepHeading
						step="chunking"
						titleId="chunking-step-title"
						icon={LayoutGridIcon}
					>
						How should each concept be split for search?
					</CreationStepHeading>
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
							<ArrowRightIcon size={14} aria-hidden="true" />
							Continue to the index
						</Button>
					</>
				}
			/>
			<p className="hint">
				The chunker splits the parse of each file. It decides how much of a file
				one search result holds. Preview every chunk runs on the published
				files. You can build more indexes with other chunkers later.
			</p>
			{hasSpreadsheet && (
				<TabularStrategyField
					value={tabularStrategy}
					onChange={setChosenTabularStrategy}
				/>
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
			<ChunkContextField
				choice={chunkContext}
				contextModel={contextModel}
				contextCalls={contextCalls}
			/>
		</form>
	);
}
