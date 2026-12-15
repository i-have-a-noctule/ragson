import type { ProviderSelection } from "@/features/providers";
import { formatInt } from "@/shared/lib/format";
import { bundleSelectionLabel } from "./bundle-selection";
import { describeChunking } from "./chunkers";
import { draftStepOf } from "./draft-steps";
import type { IndexOptions } from "./index-options";
import type {
	BundleComposerName,
	KnowledgeBaseDraft,
} from "./knowledge-base-draft-types";
import type { ChunkingConfig, KnowledgeBaseInfo } from "./knowledge-base-types";
import { composerLabel, type OfferedComposer } from "./organisers";

export type CreationStepId =
	| "source"
	| "organise"
	| "review"
	| "chunking"
	| "index";
export type CreationStepState = "done" | "current" | "upcoming" | "skipped";
export type CreationSource = "documents" | "okf_bundle";
export type SetupStep = Extract<CreationStepId, "source" | "organise">;

export interface CreationSetup {
	name: string;
	source: CreationSource;
	documents: File[];
	bundle: File[];
	composer: OfferedComposer | null;
	/** The agent model. Left undefined, the agent starts with the default LLM of the user. */
	languageModel?: ProviderSelection | null;
	/** Who reads the files; no parser uses the text parser of each format. */
	parser: Pick<IndexOptions, "parser" | "parser_model">;
}

export const EMPTY_SETUP: CreationSetup = {
	name: "",
	source: "documents",
	documents: [],
	bundle: [],
	composer: null,
	parser: { parser: null, parser_model: null },
};

export const CREATION_STEP_ORDER: readonly CreationStepId[] = [
	"source",
	"organise",
	"review",
	"chunking",
	"index",
];

export const CREATION_STEP_LABELS: Record<CreationStepId, string> = {
	source: "Source",
	organise: "Organise",
	review: "Review bundle",
	chunking: "Chunking",
	index: "Build index",
};

const PENDING_SUMMARIES: Record<CreationStepId, string> = {
	source: "Not chosen yet",
	organise: "Not chosen yet",
	review: "Not started",
	chunking: "Not chosen yet",
	index: "Not started",
};

export interface CreationStepView {
	id: CreationStepId;
	number: number;
	label: string;
	state: CreationStepState;
	summary: string;
}

interface CreationStepsInput {
	current: CreationStepId;
	organiseSkipReason: string | null;
	summaries: Partial<Record<CreationStepId, string>>;
}

function stateOf(
	position: number,
	currentPosition: number,
	isSkipped: boolean,
): CreationStepState {
	if (isSkipped) return "skipped";
	if (position < currentPosition) return "done";
	return position === currentPosition ? "current" : "upcoming";
}

export function creationSteps({
	current,
	organiseSkipReason,
	summaries,
}: CreationStepsInput): CreationStepView[] {
	const currentPosition = CREATION_STEP_ORDER.indexOf(current);
	return CREATION_STEP_ORDER.map((id, position) => {
		const isSkipped = id === "organise" && organiseSkipReason !== null;
		return {
			id,
			number: position + 1,
			label: CREATION_STEP_LABELS[id],
			state: stateOf(position, currentPosition, isSkipped),
			summary:
				(isSkipped ? organiseSkipReason : summaries[id]) ??
				PENDING_SUMMARIES[id],
		};
	});
}

interface CurrentStepInput {
	isPublished: boolean;
	hasChunking: boolean;
	hasDraft: boolean;
	setupStep: SetupStep;
}

export function currentCreationStep({
	isPublished,
	hasChunking,
	hasDraft,
	setupStep,
}: CurrentStepInput): CreationStepId {
	if (isPublished) return hasChunking ? "index" : "chunking";
	return hasDraft ? "review" : setupStep;
}

const countLabel = (count: number, noun: string) =>
	`${formatInt(count)} ${noun}${count === 1 ? "" : "s"}`;

export function reviewSummary(draft: KnowledgeBaseDraft): string {
	switch (draftStepOf(draft.status)) {
		case "processing":
			return "Building the bundle";
		case "failed":
			return "Failed, see the details";
		default: {
			const files = draft.tree.filter(
				(entry) => entry.kind === "asset" || entry.kind === "concept",
			);
			const folders = new Set(
				files
					.map((entry) => entry.path.split("/").slice(0, -1).join("/"))
					.filter(Boolean),
			);
			return folders.size
				? `${countLabel(folders.size, "folder")}, ${countLabel(files.length, "file")}`
				: countLabel(files.length, "file");
		}
	}
}

interface SourceSummaryInput {
	source: CreationSource;
	documentCount: number;
	bundleLabel: string | null;
}

export function sourceSummary({
	source,
	documentCount,
	bundleLabel,
}: SourceSummaryInput): string {
	if (source === "okf_bundle")
		return bundleLabel ? `OKF bundle, ${bundleLabel}` : "OKF bundle";
	return documentCount
		? `Documents, ${countLabel(documentCount, "file")}`
		: "Documents";
}

// The knowledge base list does not say which organiser built it, only that it was organised.
const PUBLISHED_ORGANISE_SUMMARY = "Organised into concepts";

export const organiseSummary = (
	composer: BundleComposerName,
	model: string | null | undefined,
) => (model ? `${composerLabel(composer)}, ${model}` : composerLabel(composer));

interface SummaryInput {
	setup: CreationSetup;
	draft: KnowledgeBaseDraft | undefined;
	publishedKnowledgeBase: KnowledgeBaseInfo | null;
	chunking: ChunkingConfig | null;
}

export function stepSummaries({
	setup,
	draft,
	publishedKnowledgeBase,
	chunking,
}: SummaryInput): Partial<Record<CreationStepId, string>> {
	const chunkingSummary = chunking ? describeChunking(chunking) : undefined;
	if (draft)
		return {
			source: sourceSummary({
				source: draft.mode === "import_bundle" ? "okf_bundle" : "documents",
				documentCount: draft.files.length,
				bundleLabel: null,
			}),
			organise: draft.composer
				? organiseSummary(
						draft.composer,
						draft.embedding_model ?? draft.language_model?.model,
					)
				: undefined,
			review: reviewSummary(draft),
			chunking: chunkingSummary,
		};
	if (publishedKnowledgeBase)
		return {
			source: sourceSummary({
				source:
					publishedKnowledgeBase.origin === "imported"
						? "okf_bundle"
						: "documents",
				documentCount: 0,
				bundleLabel: null,
			}),
			organise: PUBLISHED_ORGANISE_SUMMARY,
			review: "Published",
			chunking: chunkingSummary,
		};
	const hasSourceFiles =
		setup.source === "documents"
			? setup.documents.length > 0
			: setup.bundle.length > 0;
	return {
		source: hasSourceFiles
			? sourceSummary({
					source: setup.source,
					documentCount: setup.documents.length,
					bundleLabel: setup.bundle.length
						? bundleSelectionLabel(setup.bundle)
						: null,
				})
			: undefined,
		organise: setup.composer
			? organiseSummary(setup.composer, null)
			: undefined,
	};
}
