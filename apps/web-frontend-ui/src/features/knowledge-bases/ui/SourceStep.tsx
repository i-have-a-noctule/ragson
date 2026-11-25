import { ArrowRight, FileText, FolderTree, Upload } from "lucide-react";
import { type SyntheticEvent, useId } from "react";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { StepBar } from "@/shared/ui/StepBar";
import type { CreationSetup } from "../model/creation-steps";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";
import type { Readiness } from "../model/step-readiness";
import { BundleDropZone } from "./BundleDropZone";
import { ChoiceCard } from "./ChoiceCard";
import { DocumentDropZone } from "./DocumentDropZone";
import { ReadinessHint } from "./ReadinessHint";

const NAME_MAXIMUM_LENGTH = 120;
const ID_HINT_ID = "knowledge-base-id-hint";

interface SourceStepProps {
	addingTo: KnowledgeBaseInfo | null;
	setup: CreationSetup;
	knowledgeBaseId: string;
	idProblem: string | null;
	readiness: Readiness;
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
	readiness,
	isBusy,
	failureMessage,
	onSetupChange,
	onContinue,
}: SourceStepProps) {
	const readinessHintId = useId();
	const isBlocked = !isBusy && !readiness.ready;
	const isBlockedByIdProblem =
		isBlocked && idProblem !== null && readiness.reason === idProblem;
	const blockingHintId = isBlockedByIdProblem ? ID_HINT_ID : readinessHintId;
	const submit = (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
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
					<h2 className="panel-title" id="source-step-title">
						<Upload className="title-icon" aria-hidden="true" />
						{addingTo ? "Documents to add" : "What are you starting from?"}
					</h2>
				}
				actions={
					<>
						{isBlocked && !isBlockedByIdProblem && (
							<ReadinessHint id={readinessHintId} readiness={readiness} />
						)}
						<Button
							type="submit"
							variant="primary"
							disabled={isBusy || !readiness.ready}
							aria-busy={isBusy || undefined}
							aria-describedby={isBlocked ? blockingHintId : undefined}
						>
							<ArrowRight size={14} aria-hidden="true" />
							{continueLabel(setup, addingTo !== null, isBusy)}
						</Button>
					</>
				}
			/>
			{failureMessage && <Alert announces={false}>{failureMessage}</Alert>}
			{!addingTo && (
				<div className="field">
					<Label htmlFor="knowledge-base-name">Name</Label>
					<Input
						id="knowledge-base-name"
						value={setup.name}
						maxLength={NAME_MAXIMUM_LENGTH}
						required
						aria-describedby={ID_HINT_ID}
						aria-invalid={idProblem ? true : undefined}
						disabled={isBusy}
						onChange={(event) =>
							onSetupChange({ ...setup, name: event.target.value })
						}
					/>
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
				</div>
			)}
			{!addingTo && (
				<fieldset className="choice-grid" disabled={isBusy}>
					<legend className="sr-only">Source</legend>
					<ChoiceCard
						name="source"
						value="documents"
						checked={setup.source === "documents"}
						icon={<FileText aria-hidden="true" />}
						title="Documents"
						summary="PDF, Word, Excel, PowerPoint, HTML, Markdown or text. They are converted to Markdown and organised into a new OKF bundle."
						facts={["Converted for you", "You choose who organises them"]}
						onChoose={() => onSetupChange({ ...setup, source: "documents" })}
					/>
					<ChoiceCard
						name="source"
						value="okf_bundle"
						checked={setup.source === "okf_bundle"}
						icon={<FolderTree aria-hidden="true" />}
						title="An OKF bundle"
						summary="A folder or .zip of Markdown concepts with an index.md. It is validated and imported as it is, nothing is rewritten."
						facts={["Kept exactly as uploaded", "No organising step"]}
						onChoose={() => onSetupChange({ ...setup, source: "okf_bundle" })}
					/>
				</fieldset>
			)}
			{setup.source === "documents" ? (
				<DocumentDropZone
					files={setup.documents}
					isDisabled={isBusy}
					onFilesChange={(documents) => onSetupChange({ ...setup, documents })}
				/>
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
