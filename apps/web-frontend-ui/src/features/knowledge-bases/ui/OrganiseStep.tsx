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
import {
	type FileRouteGroup,
	type FileRouteGroupName,
	formatLabels,
	routeCopy,
} from "../model/file-routes";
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
import { TABULAR_STRATEGY_COPY } from "../model/tabular-strategy";
import { ChoiceCard } from "./ChoiceCard";
import { FileRouteIcon } from "./FileRouteIcon";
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
	/** The chosen table strategy, or the server default when none is chosen. */
	tabularStrategy: TabularStrategy | null;
	/** The strategies the server offers for tables, in its order. */
	tabularStrategies: readonly TabularStrategy[];
	/** The uploaded file names, by route. */
	routeGroups: readonly FileRouteGroup<string>[];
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
	tabularStrategies,
	routeGroups,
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
	const groupOf = (route: FileRouteGroupName) =>
		routeGroups.find((group) => group.route === route);
	const documentsGroup = groupOf("documents");
	const tablesGroup = groupOf("tables");
	const imagesGroup = groupOf("images");
	const hasSeveralRoutes = routeGroups.length > 1;
	const fileCount = routeGroups.reduce(
		(count, group) => count + group.items.length,
		0,
	);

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
						{hasSeveralRoutes
							? "How should each kind of file become knowledge?"
							: `Who should organise ${fileCount === 1 ? "this document" : `${fileCount} documents`} into concepts?`}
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
				{hasSeveralRoutes
					? "Each kind of file takes its own route to the OKF bundle. Pick how each one is handled. You review the result before anything is published."
					: "Both read every section of the converted documents and build the same kind of OKF bundle: topic folders of Markdown concepts with Related links. You review the result before anything is published."}
			</p>
			<RouteFieldset
				group={hasSeveralRoutes ? documentsGroup : undefined}
				hint="Converted to Markdown and split into sections. Pick who organises the sections into concepts."
				isDisabled={isStarting}
			>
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
				{documentsGroup && hasSeveralRoutes && (
					<p className="hint">{routeCopy("documents").agentAccess}</p>
				)}
			</RouteFieldset>
			{tablesGroup && (
				<RouteFieldset
					group={tablesGroup}
					hint="Pick how the agent will read the rows."
					isDisabled={isStarting}
				>
					<div className="choice-grid choice-grid-rows">
						{tabularStrategies.map((strategy) => {
							const copy = TABULAR_STRATEGY_COPY[strategy];
							return (
								<ChoiceCard
									key={strategy}
									name="tabular-strategy"
									value={strategy}
									checked={tabularStrategy === strategy}
									icon={TABULAR_STRATEGY_ICONS[strategy]}
									title={copy.label}
									summary={copy.summary}
									facts={copy.facts}
									onChoose={() => onTabularStrategyChange(strategy)}
								>
									<p className="hint">{copy.agentAccess}</p>
								</ChoiceCard>
							);
						})}
					</div>
				</RouteFieldset>
			)}
			{imagesGroup && (
				<RouteFieldset
					group={imagesGroup}
					hint={`${routeCopy("images").summary} There is nothing to choose for them.`}
					isDisabled={isStarting}
				/>
			)}
		</form>
	);
}

interface RouteFieldsetProps {
	/** The route these files take. Without one the content shows with no label. */
	group: FileRouteGroup<string> | undefined;
	hint: string;
	isDisabled: boolean;
	children?: ReactNode;
}

function RouteFieldset({
	group,
	hint,
	isDisabled,
	children,
}: RouteFieldsetProps) {
	if (!group) return children;
	return (
		<fieldset className="field" disabled={isDisabled}>
			<legend className="field-label">
				<FileRouteIcon route={group.route} className="field-label-icon" />
				{routeCopy(group.route).label} ({formatLabels(group.items).join(", ")})
			</legend>
			<p className="hint">{hint}</p>
			{children}
		</fieldset>
	);
}
