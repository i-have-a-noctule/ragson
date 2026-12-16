import { Link } from "@tanstack/react-router";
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
import { ChoiceCard } from "@/shared/ui/ChoiceCard";
import {
	ArrowRightIcon,
	CpuIcon,
	FolderTreeIcon,
	PackageIcon,
	SparklesIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { StepBar } from "@/shared/ui/StepBar";
import { useDraftOrganisers } from "../api/knowledge-base-draft-queries";
import type { CreationSetup } from "../model/creation-steps";
import type { PageCounts } from "../model/document-parser";
import {
	type FileRouteGroup,
	type FileRouteGroupName,
	formatLabels,
	routeCopy,
} from "../model/file-routes";
import type { DocumentParserInfo } from "../model/index-options";
import type { DraftOrganiserInfo } from "../model/knowledge-base-draft-types";
import {
	inOrganiserOrder,
	isOfferedComposer,
	type OfferedComposer,
	ORGANISER_COPY,
	shortModelName,
} from "../model/organisers";
import type { Readiness } from "../model/step-readiness";
import { CreationStepHeading } from "./CreationStepHeading";
import { DocumentParserField } from "./DocumentParserField";
import { FileRouteIcon } from "./FileRouteIcon";
import { ReadinessHint } from "./ReadinessHint";

const ORGANISER_ICONS: Record<OfferedComposer, ReactNode> = {
	semantic_topic: <CpuIcon aria-hidden="true" />,
	agentic: <SparklesIcon aria-hidden="true" />,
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
					<ArrowRightIcon size={14} aria-hidden="true" />
				</Link>
			</Button>
		</div>
	);
}

interface OrganiseStepProps {
	composer: OfferedComposer | null;
	languageModel: ProviderSelection | null;
	parsers: readonly DocumentParserInfo[];
	parser: CreationSetup["parser"];
	pageCounts: PageCounts;
	onParserChange: (parser: CreationSetup["parser"]) => void;
	/** The uploaded file names, by route. */
	routeGroups: readonly FileRouteGroup<string>[];
	readiness: Readiness;
	isStarting: boolean;
	failureMessage: string | null;
	onComposerChange: (composer: OfferedComposer) => void;
	onLanguageModelChange: (languageModel: ProviderSelection | null) => void;
	onBack: () => void;
	onContinue: () => void;
}

export function OrganiseStep({
	composer,
	languageModel,
	parsers,
	parser,
	pageCounts,
	onParserChange,
	routeGroups,
	readiness,
	isStarting,
	failureMessage,
	onComposerChange,
	onLanguageModelChange,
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
	const imagesGroup = groupOf("images");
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
					<CreationStepHeading
						step="organise"
						titleId="organise-step-title"
						icon={FolderTreeIcon}
					>
						{`Who should organise ${fileCount === 1 ? "this file" : `${fileCount} files`}?`}
					</CreationStepHeading>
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
							<PackageIcon size={14} aria-hidden="true" />
							{isStarting ? "Uploading" : "Build the bundle"}
						</Button>
					</>
				}
			/>
			{failureMessage && <Alert announces={false}>{failureMessage}</Alert>}
			<p className="hint">
				Your files stay exactly as you uploaded them. The organiser puts each
				file in a topic folder and writes its metadata: a title, a description,
				tags and Related links. You review the result before anything is
				published.
			</p>
			<DocumentParserField
				parsers={parsers}
				value={parser}
				pageCounts={pageCounts}
				inherited={{
					label: "Text layer",
					description:
						"Reads the text that a file already holds. It skips scans and images.",
					parser: "text_layer",
				}}
				hiddenParser="text_layer"
				disabled={isStarting}
				onChange={onParserChange}
			/>
			<RouteFieldset
				group={undefined}
				hint="Converted to Markdown and split into sections. Pick who organises the sections into concepts."
				isDisabled={isStarting}
			>
				{organisers.isPending && <Loader label="Loading organisers" />}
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
							<SparklesIcon className="field-label-icon" aria-hidden="true" />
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
			</RouteFieldset>
			{imagesGroup && !parser.parser && (
				<RouteFieldset
					group={imagesGroup}
					hint="Kept as uploaded, with no text. Choose a parser that reads images to use what they say."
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
