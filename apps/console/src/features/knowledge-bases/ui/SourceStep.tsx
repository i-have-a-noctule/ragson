import { type SyntheticEvent, useId, useRef, useState } from "react";
import { CodingAgentOption } from "@/features/mcp";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ChoiceCard } from "@/shared/ui/ChoiceCard";
import { CopyPromptButton } from "@/shared/ui/CopyPromptButton";
import {
	ArrowRightIcon,
	DocumentIcon,
	FolderTreeIcon,
	TagIcon,
	UploadIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { StepBar } from "@/shared/ui/StepBar";
import {
	type CreationSetup,
	knowledgeBaseAgentPrompt,
} from "../model/creation-steps";
import type { FileRoute } from "../model/knowledge-base-draft-types";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";
import { NAME_FIRST_MESSAGE, type Readiness } from "../model/step-readiness";
import { BundleDropZone } from "./BundleDropZone";
import { CreationStepHeading } from "./CreationStepHeading";
import { DocumentDropZone } from "./DocumentDropZone";
import { FileHandlingDrawer } from "./FileHandlingDrawer";
import { ReadinessHint } from "./ReadinessHint";

const NAME_MAXIMUM_LENGTH = 120;
const ID_HINT_ID = "knowledge-base-id-hint";
const NAME_ERROR_ID = "knowledge-base-name-error";

/** A typed name that is taken: the knowledge base is created as a numbered copy instead. */
export interface KnowledgeBaseRenaming {
	typedName: string;
	createdAs: string;
	takenByName: string;
	/** The same name exists, rather than a name close enough to share storage. */
	isRepeat: boolean;
}

interface SourceStepProps {
	addingTo: KnowledgeBaseInfo | null;
	setup: CreationSetup;
	knowledgeBaseId: string;
	idProblem: string | null;
	renaming: KnowledgeBaseRenaming | null;
	readiness: Readiness;
	/** The size of the work of the parser that reads added documents. */
	parserWork: string | null;
	/** The server's file routes, undefined until they load. */
	routes: readonly FileRoute[] | undefined;
	/** How the tables of this upload will be handled, once the routes are known. */
	isBusy: boolean;
	failureMessage: string | null;
	onSetupChange: (setup: CreationSetup) => void;
	onContinue: () => void;
}

function continueLabel(
	setup: CreationSetup,
	isAdding: boolean,
	isBusy: boolean,
) {
	if (isBusy) return "Uploading";
	if (setup.source === "okf_bundle") return "Import and validate";
	return isAdding ? "Upload and rebuild" : "Continue to organise";
}

export function SourceStep({
	addingTo,
	setup,
	knowledgeBaseId,
	idProblem,
	renaming,
	readiness,
	parserWork,
	routes,
	isBusy,
	failureMessage,
	onSetupChange,
	onContinue,
}: SourceStepProps) {
	const readinessHintId = useId();
	const nameInput = useRef<HTMLInputElement>(null);
	const [showsNameError, setShowsNameError] = useState(false);
	const isNameMissing =
		!readiness.ready && readiness.reason === NAME_FIRST_MESSAGE;
	const isBlocked = !isBusy && !readiness.ready && !isNameMissing;
	const isBlockedByIdProblem =
		isBlocked && idProblem !== null && readiness.reason === idProblem;
	const blockingHintId = isBlockedByIdProblem ? ID_HINT_ID : readinessHintId;
	const usesCodingAgent = !addingTo && setup.source === "coding_agent";
	const agentPrompt = knowledgeBaseAgentPrompt(setup.name);
	const submit = (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (usesCodingAgent) return;
		if (isNameMissing) {
			setShowsNameError(true);
			nameInput.current?.focus();
			return;
		}
		onContinue();
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="source-step-title"
			onSubmit={submit}
		>
			<StepBar
				heading={
					<CreationStepHeading
						step="source"
						titleId="source-step-title"
						icon={UploadIcon}
					>
						{addingTo ? "Documents to add" : "What are you starting from?"}
					</CreationStepHeading>
				}
				actions={
					<>
						{isBlocked && !isBlockedByIdProblem && (
							<ReadinessHint id={readinessHintId} readiness={readiness} />
						)}
						{usesCodingAgent ? (
							<CopyPromptButton prompt={agentPrompt} variant="primary" />
						) : (
							<Button
								type="submit"
								variant="primary"
								disabled={isBusy || isBlocked}
								aria-busy={isBusy || undefined}
								aria-describedby={isBlocked ? blockingHintId : undefined}
							>
								<ArrowRightIcon size={14} aria-hidden="true" />
								{continueLabel(setup, addingTo !== null, isBusy)}
							</Button>
						)}
					</>
				}
			/>
			{parserWork && (
				<p className="hint" role="status">
					{parserWork}
				</p>
			)}
			{failureMessage && <Alert announces={false}>{failureMessage}</Alert>}
			{!addingTo && (
				<div className="field">
					<Label htmlFor="knowledge-base-name" icon={TagIcon}>
						{usesCodingAgent ? "Name (optional)" : "Name (required)"}
					</Label>
					<Input
						ref={nameInput}
						id="knowledge-base-name"
						value={setup.name}
						maxLength={NAME_MAXIMUM_LENGTH}
						required
						aria-describedby={
							showsNameError && isNameMissing
								? `${NAME_ERROR_ID} ${ID_HINT_ID}`
								: ID_HINT_ID
						}
						aria-invalid={
							idProblem || (showsNameError && isNameMissing) ? true : undefined
						}
						disabled={isBusy}
						onChange={(event) =>
							onSetupChange({ ...setup, name: event.target.value })
						}
					/>
					{showsNameError && isNameMissing && (
						<p className="field-error" id={NAME_ERROR_ID} role="alert">
							Enter a name to continue
						</p>
					)}
					<p className="hint" id={ID_HINT_ID}>
						{idProblem ?? (
							<>
								Id{" "}
								<code className="index-chip">
									{knowledgeBaseId || "set by the name"}
								</code>
							</>
						)}
					</p>
					{renaming && (
						<Alert tone="notice">
							<span>
								{renaming.isRepeat ? (
									<>
										A knowledge base named{" "}
										<strong>{renaming.takenByName}</strong> already exists.
									</>
								) : (
									<>
										<strong>{renaming.typedName}</strong> would share storage
										with the knowledge base{" "}
										<strong>{renaming.takenByName}</strong>.
									</>
								)}{" "}
								This one will be created as{" "}
								<strong>{renaming.createdAs}</strong>. To use another name,
								change it above.
							</span>
						</Alert>
					)}
				</div>
			)}
			{!addingTo && (
				<fieldset className="choice-grid" disabled={isBusy}>
					<legend className="sr-only">Source</legend>
					<CodingAgentOption
						name="source"
						value="coding_agent"
						checked={usesCodingAgent}
						summary="Your agent uploads the files from the inbox folder through MCP, asks you the open choices, and returns the review link before it publishes."
						prompt={agentPrompt}
						hasCopyButton={false}
						onChoose={() => onSetupChange({ ...setup, source: "coding_agent" })}
					/>
					<ChoiceCard
						name="source"
						value="documents"
						checked={setup.source === "documents"}
						icon={<DocumentIcon aria-hidden="true" />}
						title="Documents to convert"
						summary="Pick this if you have PDF, Word, Excel, PowerPoint, HTML, Markdown or text files. They are converted to Markdown and organised into a new OKF bundle."
						facts={["Converted for you", "You choose who organises them"]}
						onChoose={() => onSetupChange({ ...setup, source: "documents" })}
					/>
					<ChoiceCard
						name="source"
						value="okf_bundle"
						checked={setup.source === "okf_bundle"}
						icon={<FolderTreeIcon aria-hidden="true" />}
						title="Ready-made bundle (OKF)"
						summary="Pick this if you already have a folder or .zip of Markdown concepts with an index.md. It is validated and imported as it is, nothing is rewritten."
						facts={["Kept exactly as uploaded", "No organising step"]}
						onChoose={() => onSetupChange({ ...setup, source: "okf_bundle" })}
					/>
				</fieldset>
			)}
			{usesCodingAgent ? null : setup.source === "documents" ? (
				<>
					<DocumentDropZone
						files={setup.documents}
						routes={routes}
						isDisabled={isBusy}
						onFilesChange={(documents) =>
							onSetupChange({ ...setup, documents })
						}
					/>
					{routes && setup.documents.length > 0 && (
						<FileHandlingDrawer
							fileNames={setup.documents.map((document) => document.name)}
							routes={routes}
						/>
					)}
				</>
			) : (
				<BundleDropZone
					files={setup.bundle}
					isDisabled={isBusy}
					onFilesChange={(bundle) => onSetupChange({ ...setup, bundle })}
				/>
			)}
			{addingTo && (
				<p className="hint">
					The whole knowledge base is rebuilt from every document with the
					organiser it was created with, so concept paths can move. Review the
					result before publishing.
				</p>
			)}
		</form>
	);
}
