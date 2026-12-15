import { type SyntheticEvent, useId, useState } from "react";
import { type ProviderSelection, useProviders } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { DatabaseIcon, HammerIcon } from "@/shared/ui/icons";
import { StepBar } from "@/shared/ui/StepBar";
import { useContextCalls } from "../api/chunk-context-queries";
import { useBuildIndex } from "../api/knowledge-base-mutations";
import { useHoldsSpreadsheet } from "../api/knowledge-base-queries";
import { chunkContextReadiness } from "../model/chunk-context";
import { DEFAULT_INDEX_ID, describeChunking } from "../model/chunkers";
import { DEFAULT_INDEX_OPTIONS } from "../model/index-options";
import type { ChunkingConfig } from "../model/knowledge-base-types";
import {
	embeddingReadiness,
	firstUnready,
	READY,
} from "../model/step-readiness";
import { ContextCost } from "./ChunkContextField";
import { CreationStepHeading } from "./CreationStepHeading";
import { EmbeddingPicker } from "./EmbeddingPicker";
import { IndexBuildStatus } from "./IndexBuildStatus";
import { ReadinessHint } from "./ReadinessHint";
import { useContextModel, useLateChunkingProblem } from "./useChunkContext";

interface IndexStepProps {
	knowledgeBaseId: string;
	documentCount: number | undefined;
	chunking: ChunkingConfig;
	onBack: () => void;
}

export function IndexStep({
	knowledgeBaseId,
	documentCount,
	chunking,
	onBack,
}: IndexStepProps) {
	const providers = useProviders();
	const hasSpreadsheet = useHoldsSpreadsheet(knowledgeBaseId);
	const buildIndex = useBuildIndex();
	const [embedding, setEmbedding] = useState<ProviderSelection | null>(null);
	const [builtWith, setBuiltWith] = useState<{
		embedding: ProviderSelection | null;
	} | null>(null);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const chosenEmbedding = embedding?.model.trim()
		? { ...embedding, model: embedding.model.trim() }
		: null;
	const isStarting = buildIndex.isPending;
	const isContextual = chunking.chunk_context === "contextual";
	const contextModel = useContextModel();
	const contextCalls = useContextCalls(
		knowledgeBaseId,
		documentCount,
		chunking,
	);
	const lateProblem = useLateChunkingProblem(chosenEmbedding);
	const readiness = firstUnready(
		embeddingReadiness(embedding),
		chunking.chunk_context === "late" && lateProblem !== null
			? { ready: false, reason: `Late chunking: ${lateProblem}` }
			: READY,
		chunkContextReadiness(chunking.chunk_context, contextModel, contextCalls),
	);
	const readinessHintId = useId();
	const isBlocked = !isStarting && !readiness.ready;

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFailureMessage(null);
		try {
			await buildIndex.mutateAsync({
				knowledgeBaseId,
				build: {
					chunking,
					options: DEFAULT_INDEX_OPTIONS,
					replace_default: true,
					embedding: chosenEmbedding,
				},
			});
			setBuiltWith({ embedding: chosenEmbedding });
		} catch (error) {
			setFailureMessage(messageOf(error, "The build could not start."));
		}
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="index-step-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<CreationStepHeading
						step="index"
						titleId="index-step-title"
						icon={DatabaseIcon}
					>
						Build the default index
					</CreationStepHeading>
				}
				actions={
					!builtWith && (
						<>
							{isBlocked && (
								<ReadinessHint id={readinessHintId} readiness={readiness} />
							)}
							<Button
								type="button"
								variant="quiet"
								disabled={isStarting}
								onClick={onBack}
							>
								Back
							</Button>
							<Button
								type="submit"
								variant="primary"
								disabled={isStarting || !readiness.ready}
								aria-busy={isStarting || undefined}
								aria-describedby={isBlocked ? readinessHintId : undefined}
							>
								<HammerIcon size={14} aria-hidden="true" />
								{isStarting ? "Starting build" : "Build index"}
							</Button>
						</>
					)
				}
			/>
			{failureMessage && <Alert announces={false}>{failureMessage}</Alert>}
			<p className="hint">
				Chunking: {describeChunking(chunking)}. Every chunk is embedded once, so
				this takes about as long as the documents are large.
			</p>
			{!builtWith && isContextual && (
				<ContextCost contextModel={contextModel} contextCalls={contextCalls} />
			)}
			{!builtWith && (
				<EmbeddingPicker
					providers={providers}
					selection={embedding}
					onSelectionChange={setEmbedding}
				/>
			)}
			{builtWith && (
				<IndexBuildStatus
					knowledgeBaseId={knowledgeBaseId}
					indexId={DEFAULT_INDEX_ID}
					embedding={builtWith.embedding}
					tableHandling={hasSpreadsheet ? chunking.tabular_strategy : null}
				/>
			)}
		</form>
	);
}
