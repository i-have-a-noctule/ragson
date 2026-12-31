import type { BundleComposerName } from "./knowledge-base-draft-types";

export type OfferedComposer = Exclude<BundleComposerName, "hybrid_topic">;

interface OrganiserCopy {
	label: string;
	summary: string;
	facts: readonly string[];
}

export const ORGANISER_COPY: Record<OfferedComposer, OrganiserCopy> = {
	semantic_topic: {
		label: "Local clustering",
		summary:
			"A small embedding model on this server reads every file and puts the files that mean the same thing in one topic folder.",
		facts: ["Runs on this server", "No token cost", "Same files, same folders"],
	},
	agentic: {
		label: "AI folders",
		summary:
			"A language model reads an excerpt of every file, proposes topic folders and writes the title, description, tags, summary and links of each file. The files are never changed.",
		facts: [
			"Uses your language model",
			"Spends tokens",
			"Results can vary between runs",
		],
	},
};

const COMPOSER_LABELS: Record<BundleComposerName, string> = {
	semantic_topic: ORGANISER_COPY.semantic_topic.label,
	agentic: ORGANISER_COPY.agentic.label,
	hybrid_topic: "Keyword clustering",
};

export const composerLabel = (composer: BundleComposerName) =>
	COMPOSER_LABELS[composer];

export const isOfferedComposer = (
	composer: BundleComposerName,
): composer is OfferedComposer => composer !== "hybrid_topic";

export const shortModelName = (modelId: string) =>
	modelId.split("/").pop() || modelId;

/** AI folders comes first: it is the organiser most knowledge bases use. */
export const ORGANISER_ORDER: readonly OfferedComposer[] = [
	"agentic",
	"semantic_topic",
];

const ORGANISER_RANKS: ReadonlyMap<string, number> = new Map(
	ORGANISER_ORDER.map((composer, rank) => [composer, rank]),
);

export function inOrganiserOrder<Organiser extends { composer: string }>(
	organiserList: readonly Organiser[],
): Organiser[] {
	const rankOf = (organiser: Organiser) =>
		ORGANISER_RANKS.get(organiser.composer) ?? ORGANISER_ORDER.length;
	return [...organiserList].sort((left, right) => rankOf(left) - rankOf(right));
}
