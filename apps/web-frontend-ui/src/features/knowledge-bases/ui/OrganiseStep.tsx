import { Link } from "@tanstack/react-router";
import {
	ArrowRight,
	Cpu,
	FolderTree,
	Package,
	Rows3,
	Sparkles,
	Table2,
} from "lucide-react";
import { type ReactNode, type SyntheticEvent, useId, useState } from "react";
import {
	LanguageModelPicker,
	type ProviderSelection,
	useDownloadLocalModel,
	useProviders,
} from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { StepBar } from "@/shared/ui/StepBar";
import { useDraftOrganisers } from "../api/knowledge-base-draft-queries";
import type {
	DraftOrganiserInfo,
	TabularStrategy,
} from "../model/knowledge-base-draft-types";
import {
	inOrganiserOrder,
	isOfferedComposer,
	type OfferedComposer,
	ORGANISER_COPY,
	shortModelName,
} from "../model/organisers";
import type { Readiness } from "../model/step-readiness";
import { TABULAR_STRATEGY_OPTIONS } from "../model/tabular-strategy";
import { ChoiceCard } from "./ChoiceCard";
import { ReadinessHint } from "./ReadinessHint";

const ORGANISER_ICONS: Record<OfferedComposer, ReactNode> = {
	semantic_topic: <Cpu aria-hidden="true" />,
	agentic: <Sparkles aria-hidden="true" />,
};

const TABULAR_STRATEGY_ICONS: Record<TabularStrategy, ReactNode> = {
	table_profiles: <Table2 aria-hidden="true" />,
	rows_as_text: <Rows3 aria-hidden="true" />,
};

interface OrganiserNoteProps {
	organiser: DraftOrganiserInfo;
	/** The agent picks its model under the cards, so its card does not repeat it. */
	showsModel: boolean;
	isDownloading: boolean;
	onDownload: () => void;
}

function OrganiserNote({
	organiser,
	showsModel,
	isDownloading,
	onDownload,
}: OrganiserNoteProps) {
	if (organiser.available && !showsModel) return null;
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
					<Button type="button" variant="secondary" onClick={onDownload}>
						Download {modelName}
					</Button>
				)}
			</div>
		);
	}
	return (
		<div className="choice-note">
			<p className="hint">{organiser.unavailable_reason}</p>
			<Button asChild variant="text">
				<Link to="/providers">
					Open Providers
					<ArrowRight size={14} aria-hidden="true" />
				</Link>
			</Button>
		</div>
	);
}

interface OrganiseStepProps {
	composer: OfferedComposer | null;
	languageModel: ProviderSelection | null;
	tabularStrategy: TabularStrategy;
	hasTabularFiles: boolean;
	documentCount: number;
	readiness: Readiness;
	isStarting: boolean;
	failureMessage: string | null;
	onComposerChange: (composer: OfferedComposer) => void;
	onLanguageModelChange: (languageModel: ProviderSelection | null) => void;
	onTabularStrategyChange: (tabularStrategy: TabularStrategy) => void;
	onBack: () => void;
	onContinue: () => void;
}

export function OrganiseStep({
	composer,
	languageModel,
	tabularStrategy,
	hasTabularFiles,
	documentCount,
	readiness,
	isStarting,
	failureMessage,
	onComposerChange,
	onLanguageModelChange,
	onTabularStrategyChange,
	onBack,
	onContinue,
}: OrganiseStepProps) {
	const readinessHintId = useId();
	const isBlocked = !isStarting && !readiness.ready;
	const downloadModel = useDownloadLocalModel();
	const [hasStartedDownload, setHasStartedDownload] = useState(false);
	const [downloadFailure, setDownloadFailure] = useState<string | null>(null);
	const organisers = useDraftOrganisers({
		isWaitingForModel: hasStartedDownload,
	});
	const providers = useProviders();
	const organiserList = inOrganiserOrder(organisers.data ?? []);
	const isAgenticChosen =
		composer === "agentic" &&
		organiserList.some(
			(organiser) => organiser.composer === "agentic" && organiser.available,
		);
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
			<StepBar
				heading={
					<h2 className="panel-title" id="organise-step-title">
						<FolderTree className="title-icon" aria-hidden="true" />
						Who should organise{" "}
						{documentCount === 1
							? "this document"
							: `${documentCount} documents`}{" "}
						into concepts?
					</h2>
				}
				actions={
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
							<Package size={14} aria-hidden="true" />
							{isStarting ? "Uploading" : "Build the bundle"}
						</Button>
					</>
				}
			/>
			{failureMessage && <Alert announces={false}>{failureMessage}</Alert>}
			<p className="hint">
				Both read every section of the converted documents and build the same
				kind of OKF bundle: topic folders of Markdown concepts with Related
				links. You review the result before anything is published.
			</p>
			{organisers.isPending && (
				<div className="choice-grid choice-grid-rows">
					<span className="skeleton skeleton-choice" />
					<span className="skeleton skeleton-choice" />
				</div>
			)}
			{organisers.isError && (
				<Alert>
					{messageOf(organisers.error, "Could not load the organisers.")}{" "}
					<Button
						type="button"
						variant="quiet"
						onClick={() => void organisers.refetch()}
					>
						Retry
					</Button>
				</Alert>
			)}
			{organiserList.length > 0 && (
				<fieldset
					className="choice-grid choice-grid-rows"
					disabled={isStarting}
				>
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
									showsModel={offered !== "agentic"}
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
			{isAgenticChosen && (
				<fieldset className="field" disabled={isStarting}>
					<legend className="field-label">
						<Sparkles className="field-label-icon" aria-hidden="true" />
						The agent model
					</legend>
					<p className="hint">
						Starts with your default language model. Change it for this
						knowledge base only.
					</p>
					<LanguageModelPicker
						providers={providers}
						selection={languageModel}
						onSelectionChange={onLanguageModelChange}
					/>
				</fieldset>
			)}
			{downloadFailure && <Alert announces={false}>{downloadFailure}</Alert>}
			{hasTabularFiles && (
				<fieldset className="field" disabled={isStarting}>
					<legend className="field-label">
						<Table2 className="field-label-icon" aria-hidden="true" />
						Tables (CSV and Excel)
					</legend>
					<div className="choice-grid choice-grid-rows">
						{TABULAR_STRATEGY_OPTIONS.map((option) => (
							<ChoiceCard
								key={option.id}
								name="tabular-strategy"
								value={option.id}
								checked={tabularStrategy === option.id}
								icon={TABULAR_STRATEGY_ICONS[option.id]}
								title={option.label}
								summary={option.summary}
								facts={option.facts}
								onChoose={() => onTabularStrategyChange(option.id)}
							/>
						))}
					</div>
				</fieldset>
			)}
		</form>
	);
}
