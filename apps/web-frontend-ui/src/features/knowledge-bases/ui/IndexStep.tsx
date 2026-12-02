import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Database, Hammer } from "lucide-react";
import { type SyntheticEvent, useId, useState } from "react";
import { type ProviderSelection, useProviders } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { StatusPill } from "@/shared/ui/StatusPill";
import { StepBar } from "@/shared/ui/StepBar";
import { useBuildIndex } from "../api/knowledge-base-mutations";
import { indexesQueryOptions } from "../api/knowledge-base-queries";
import { describeChunking } from "../model/chunkers";
import type { ChunkingConfig } from "../model/knowledge-base-types";
import { embeddingReadiness } from "../model/step-readiness";
import { EmbeddingPicker } from "./EmbeddingPicker";
import { IndexBuildProgress } from "./IndexBuildProgress";
import { ReadinessHint } from "./ReadinessHint";

interface IndexStepProps {
	knowledgeBaseId: string;
	chunking: ChunkingConfig;
	onBack: () => void;
}

function BuildStatus({
	knowledgeBaseId,
	embedding,
}: {
	knowledgeBaseId: string;
	embedding: ProviderSelection | null;
}) {
	const indexes = useQuery(indexesQueryOptions(knowledgeBaseId, embedding));
	const defaultIndex = indexes.data?.find((index) => index.is_default);
	if (indexes.isError)
		return (
			<Alert>
				{messageOf(indexes.error, "Could not load the index status.")}
			</Alert>
		);
	if (!defaultIndex || defaultIndex.status === "building")
		return (
			<div className="draft-stages">
				<div className="draft-stage" data-state="running" aria-live="polite">
					<span>Chunking and embedding every concept</span>
					<StatusPill status="running" label="Building" />
				</div>
				<IndexBuildProgress progress={defaultIndex?.progress} />
			</div>
		);
	if (defaultIndex.status === "failed")
		return <Alert>{defaultIndex.error ?? "The index build failed."}</Alert>;
	return (
		<div className="draft-stages" aria-live="polite">
			<div className="draft-stage">
				<span>{knowledgeBaseId} is indexed and ready for questions.</span>
				<StatusPill status="done" label="Ready" />
			</div>
			<div className="run-actions">
				<Button asChild variant="quiet">
					<Link to="/knowledge-bases">Go to knowledge bases</Link>
				</Button>
				<Button asChild variant="secondary">
					<Link to="/experiments/new">Run an experiment on it</Link>
				</Button>
			</div>
		</div>
	);
}

export function IndexStep({
	knowledgeBaseId,
	chunking,
	onBack,
}: IndexStepProps) {
	const providers = useProviders();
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
	const readiness = embeddingReadiness(embedding);
	const readinessHintId = useId();
	const isBlocked = !isStarting && !readiness.ready;

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFailureMessage(null);
		try {
			await buildIndex.mutateAsync({
				knowledgeBaseId,
				build: { chunking, replace_default: true, embedding: chosenEmbedding },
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
					<h2 className="panel-title" id="index-step-title">
						<Database className="title-icon" aria-hidden="true" />
						Build the default index
					</h2>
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
								<Hammer size={14} aria-hidden="true" />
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
			{!builtWith && (
				<EmbeddingPicker
					providers={providers}
					selection={embedding}
					onSelectionChange={setEmbedding}
				/>
			)}
			{builtWith && (
				<BuildStatus
					knowledgeBaseId={knowledgeBaseId}
					embedding={builtWith.embedding}
				/>
			)}
		</form>
	);
}
