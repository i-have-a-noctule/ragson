import { ArrowRight } from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { StepBar } from "@/shared/ui/StepBar";
import {
	defaultDrafts,
	type ParameterDrafts,
	readChunkingDraft,
} from "../model/chunking-draft";
import type {
	ChunkerName,
	ChunkingConfig,
} from "../model/knowledge-base-types";
import { ChunkingPreviewDrawer } from "./ChunkingPreviewDrawer";
import { ChunkingStrategyFields } from "./ChunkingStrategyFields";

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
	const [drafts, setDrafts] = useState<ParameterDrafts>(() =>
		defaultDrafts(RECOMMENDED_CHUNKER),
	);
	const [hasEditedSinceCheck, setHasEditedSinceCheck] = useState(true);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const draft = readChunkingDraft(chunker, drafts);
	const invalidKey =
		!draft.ok && !hasEditedSinceCheck ? draft.invalidKey : null;

	const submit = (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!draft.ok) {
			setHasEditedSinceCheck(false);
			setFailureMessage(draft.message);
			return;
		}
		setFailureMessage(null);
		onConfirm(draft.chunking);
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
						<Button type="submit" variant="primary">
							<ArrowRight size={14} aria-hidden="true" />
							Continue to the index
						</Button>
					</>
				}
			/>
			{failureMessage && <Alert announces={false}>{failureMessage}</Alert>}
			<p className="hint">
				Each OKF concept is one Markdown file. The chunker decides how much of a
				concept one search result holds. Preview every chunk runs on the
				published concepts. You can build more indexes with other chunkers
				later.
			</p>
			<ChunkingStrategyFields
				chunker={chunker}
				drafts={drafts}
				invalidKey={invalidKey}
				recommendedChunker={RECOMMENDED_CHUNKER}
				recommendationLabel="Recommended for OKF bundles"
				onChunkerChange={(nextChunker) => {
					setChunker(nextChunker);
					setDrafts(defaultDrafts(nextChunker));
				}}
				onDraftChange={(key, value) => {
					setDrafts({ ...drafts, [key]: value });
					setHasEditedSinceCheck(true);
				}}
			/>
		</form>
	);
}
