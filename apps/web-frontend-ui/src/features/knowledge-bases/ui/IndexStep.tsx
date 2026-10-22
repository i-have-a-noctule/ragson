import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Hammer } from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { type ProviderSelection, useProviders } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { StatusPill } from "@/shared/ui/StatusPill";
import { useBuildIndex } from "../api/knowledge-base-mutations";
import { indexesQueryOptions } from "../api/knowledge-base-queries";
import { describeChunking } from "../model/chunkers";
import type { ChunkingConfig } from "../model/knowledge-base-types";
import { EmbeddingPicker } from "./EmbeddingPicker";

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
			<div className="draft-stage" data-state="running" aria-live="polite">
				<span>Chunking and embedding every concept</span>
				<StatusPill status="running" label="Building" />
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
				<Link to="/knowledge-bases" className="btn btn-quiet">
					Go to knowledge bases
				</Link>
				<Link to="/experiments/new" className="btn btn-link">
					Run an experiment on it
				</Link>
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

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (embedding && !chosenEmbedding) {
			setFailureMessage(
				"Pick an embedding model or set Embedding back to Server default.",
			);
			return;
		}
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
			<h2 className="panel-title" id="index-step-title">
				Build the default index
			</h2>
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
			{builtWith ? (
				<BuildStatus
					knowledgeBaseId={knowledgeBaseId}
					embedding={builtWith.embedding}
				/>
			) : (
				<div className="run-actions">
					<button
						type="button"
						className="btn btn-quiet"
						disabled={isStarting}
						onClick={onBack}
					>
						Back
					</button>
					<button
						type="submit"
						className="btn btn-primary"
						disabled={isStarting}
						aria-busy={isStarting || undefined}
					>
						<Hammer size={14} aria-hidden="true" />
						{isStarting ? "Starting build" : "Build index"}
					</button>
				</div>
			)}
			{failureMessage && <Alert announces={false}>{failureMessage}</Alert>}
		</form>
	);
}
