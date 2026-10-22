import { Link } from "@tanstack/react-router";
import { Cpu, Package, Sparkles } from "lucide-react";
import { type ReactNode, type SyntheticEvent, useState } from "react";
import { useDownloadLocalModel } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { useDraftOrganisers } from "../api/knowledge-base-draft-queries";
import type { DraftOrganiserInfo } from "../model/knowledge-base-draft-types";
import {
	isOfferedComposer,
	type OfferedComposer,
	ORGANISER_COPY,
	shortModelName,
} from "../model/organisers";
import { ChoiceCard } from "./ChoiceCard";

const ORGANISER_ICONS: Record<OfferedComposer, ReactNode> = {
	semantic_topic: <Cpu aria-hidden="true" />,
	agentic: <Sparkles aria-hidden="true" />,
};

interface OrganiserNoteProps {
	organiser: DraftOrganiserInfo;
	isDownloading: boolean;
	onDownload: () => void;
}

function OrganiserNote({
	organiser,
	isDownloading,
	onDownload,
}: OrganiserNoteProps) {
	if (organiser.available)
		return (
			<p className="hint">
				Uses <code className="index-chip">{organiser.model}</code>
			</p>
		);
	if (organiser.needs_model_download && organiser.model) {
		const modelName = shortModelName(organiser.model);
		return (
			<div className="choice-note">
				<p className="hint">
					{isDownloading
						? `Downloading ${modelName}. This page updates when it is ready.`
						: `Needs the local model ${modelName}, which is not on this server yet.`}
				</p>
				{!isDownloading && (
					<button type="button" className="btn btn-quiet" onClick={onDownload}>
						Download {modelName}
					</button>
				)}
			</div>
		);
	}
	return (
		<div className="choice-note">
			<p className="hint">{organiser.unavailable_reason}</p>
			<Link to="/providers" className="btn btn-link">
				Open Providers
			</Link>
		</div>
	);
}

interface OrganiseStepProps {
	composer: OfferedComposer | null;
	documentCount: number;
	isStarting: boolean;
	failureMessage: string | null;
	onComposerChange: (composer: OfferedComposer) => void;
	onBack: () => void;
	onContinue: () => void;
}

export function OrganiseStep({
	composer,
	documentCount,
	isStarting,
	failureMessage,
	onComposerChange,
	onBack,
	onContinue,
}: OrganiseStepProps) {
	const downloadModel = useDownloadLocalModel();
	const [hasStartedDownload, setHasStartedDownload] = useState(false);
	const [downloadFailure, setDownloadFailure] = useState<string | null>(null);
	const organisers = useDraftOrganisers({
		isWaitingForModel: hasStartedDownload,
	});
	const organiserList = organisers.data ?? [];
	const isSemanticReady = organiserList.some(
		(organiser) =>
			organiser.composer === "semantic_topic" && organiser.available,
	);
	const isDownloading = hasStartedDownload && !isSemanticReady;

	const download = async (modelId: string) => {
		setDownloadFailure(null);
		try {
			await downloadModel.mutateAsync({
				modelId,
				capability: "embedding",
				acceptRemoteCode: false,
			});
			setHasStartedDownload(true);
		} catch (error) {
			setDownloadFailure(messageOf(error, "The download could not start."));
		}
	};

	const submit = (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		onContinue();
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="organise-step-title"
			onSubmit={submit}
		>
			<h2 className="panel-title" id="organise-step-title">
				Who should organise{" "}
				{documentCount === 1 ? "this document" : `${documentCount} documents`}{" "}
				into concepts?
			</h2>
			<p className="hint">
				Both read every section of the converted documents and build the same
				kind of OKF bundle: topic folders of Markdown concepts with Related
				links. You review the result before anything is published.
			</p>
			{organisers.isPending && (
				<div className="choice-grid">
					<span className="skeleton skeleton-node" />
					<span className="skeleton skeleton-node" />
				</div>
			)}
			{organisers.isError && (
				<Alert>
					{messageOf(organisers.error, "Could not load the organisers.")}{" "}
					<button
						type="button"
						className="text-btn"
						onClick={() => void organisers.refetch()}
					>
						Retry
					</button>
				</Alert>
			)}
			{organiserList.length > 0 && (
				<fieldset className="choice-grid" disabled={isStarting}>
					<legend className="sr-only">Organiser</legend>
					{organiserList.map((organiser) => {
						if (!isOfferedComposer(organiser.composer)) return null;
						const offered = organiser.composer;
						const copy = ORGANISER_COPY[offered];
						return (
							<ChoiceCard
								key={offered}
								name="organiser"
								value={offered}
								checked={composer === offered}
								disabled={!organiser.available}
								icon={ORGANISER_ICONS[offered]}
								title={copy.label}
								summary={copy.summary}
								facts={copy.facts}
								onChoose={() => onComposerChange(offered)}
							>
								<OrganiserNote
									organiser={organiser}
									isDownloading={isDownloading}
									onDownload={() =>
										organiser.model && void download(organiser.model)
									}
								/>
							</ChoiceCard>
						);
					})}
				</fieldset>
			)}
			{downloadFailure && <Alert announces={false}>{downloadFailure}</Alert>}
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
					<Package size={14} aria-hidden="true" />
					{isStarting ? "Uploading" : "Build the bundle"}
				</button>
			</div>
			{failureMessage && <Alert announces={false}>{failureMessage}</Alert>}
		</form>
	);
}
