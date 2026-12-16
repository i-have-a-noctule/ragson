import { codingAgentPrompt } from "@/features/mcp";
import type { ProviderSelection } from "@/features/providers";
import { formatInt } from "@/shared/lib/format";
import { bundleSelectionLabel } from "./bundle-selection";
import { draftStepOf } from "./draft-steps";
import type { ParserChoice } from "./index-options";
import type {
	BundleComposerName,
	KnowledgeBaseDraft,
} from "./knowledge-base-draft-types";
import type { KnowledgeBaseInfo } from "./knowledge-base-types";
import { composerLabel, type OfferedComposer } from "./organisers";

export type CreationStepId = "source" | "organise" | "review";
export type CreationStepState = "done" | "current" | "upcoming" | "skipped";
export type CreationSource = "coding_agent" | "documents" | "okf_bundle";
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
	parser: ParserChoice;
}

export const EMPTY_SETUP: CreationSetup = {
	name: "",
	source: "coding_agent",
	documents: [],
	bundle: [],
	composer: null,
	parser: { parser: null, parser_model: null },
};

export const CREATION_STEP_ORDER: readonly CreationStepId[] = [
	"source",
	"organise",
	"review",
];

export const CREATION_STEP_LABELS: Record<CreationStepId, string> = {
	source: "Source",
	organise: "Organise",
	review: "Review and publish",
};

const PENDING_SUMMARIES: Record<CreationStepId, string> = {
	source: "Not chosen yet",
	organise: "Not chosen yet",
	review: "Not started",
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
	hasDraft: boolean;
	setupStep: SetupStep;
}

export function currentCreationStep({
	hasDraft,
	setupStep,
}: CurrentStepInput): CreationStepId {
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
}

export function stepSummaries({
	setup,
	draft,
	publishedKnowledgeBase,
}: SummaryInput): Partial<Record<CreationStepId, string>> {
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

const KNOWLEDGE_BASE_OPEN_DECISIONS = [
	"Which files or folder of the inbox to upload",
	"Who organises them into concepts (the organiser)",
	"Which document parser reads them",
];

/** The prompt of the coding agent choice: a typed name is a fact, the rest is asked. */
export function knowledgeBaseAgentPrompt(typedName: string): string {
	const name = typedName.trim();
	return codingAgentPrompt({
		action: "build-knowledge-base",
		facts: name ? [{ label: "Knowledge base name", value: name }] : [],
		openDecisions: name
			? KNOWLEDGE_BASE_OPEN_DECISIONS
			: [...KNOWLEDGE_BASE_OPEN_DECISIONS, "The knowledge base name"],
	});
}
