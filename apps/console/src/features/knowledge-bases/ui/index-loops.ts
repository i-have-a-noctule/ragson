import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";

const vectors = () => import("./index-loop-scenes");
const chunks = () => import("./chunk-loop-scenes");

/** The loops of the options of an index and of its entity graph. */
export const INDEX_LOOPS = {
	documentParser: {
		name: "Document parser",
		question: "How does a scan or a complex page become text?",
		loadScene: () => vectors().then((scenes) => scenes.documentParserLoop),
	},
	vectorSize: {
		name: "Vector size",
		question: "How many numbers does the index keep for each passage?",
		loadScene: () => vectors().then((scenes) => scenes.vectorSizeLoop),
	},
	vectorFormat: {
		name: "Vector format",
		question: "How much memory does each number take?",
		loadScene: () => vectors().then((scenes) => scenes.vectorFormatLoop),
	},
	entityGraph: {
		name: "Entity graph",
		question: "How do names and facts connect passages from different files?",
		loadScene: () => vectors().then((scenes) => scenes.entityGraphLoop),
	},
	tables: {
		name: "Tables",
		question: "Is a table one profile with SQL behind it, or text by rows?",
		loadScene: () => chunks().then((scenes) => scenes.tableStrategyLoop),
	},
	breadcrumb: {
		name: "Breadcrumb",
		question: "How does a chunk say which file and section it comes from?",
		loadScene: () => chunks().then((scenes) => scenes.breadcrumbLoop),
	},
} as const satisfies Record<string, ConceptLoop>;

type ChunkingLoop = Omit<ConceptLoop, "name">;

const CHUNK_SIZE: ChunkingLoop = {
	question: "How much text goes in one chunk?",
	loadScene: () => chunks().then((scenes) => scenes.chunkSizeLoop),
};
const CHUNK_OVERLAP: ChunkingLoop = {
	question: "How much of one chunk comes again in the next one?",
	loadScene: () => chunks().then((scenes) => scenes.chunkOverlapLoop),
};
const parentChunk = (question: string): ChunkingLoop => ({
	question,
	loadScene: () => chunks().then((scenes) => scenes.parentChunkLoop),
});

const CHUNKING_LOOPS = new Map<string, ChunkingLoop>([
	["chunk_size", CHUNK_SIZE],
	["sentences_per_chunk", CHUNK_SIZE],
	["max_chunk_characters", CHUNK_SIZE],
	["chunk_overlap", CHUNK_OVERLAP],
	["sentence_overlap", CHUNK_OVERLAP],
	[
		"min_section_characters",
		{
			question: "What happens to a section that is too short to stand alone?",
			loadScene: () => chunks().then((scenes) => scenes.minimumSectionLoop),
		},
	],
	[
		"breakpoint_percentile",
		{
			question: "How big must a jump of topic be to cut the text there?",
			loadScene: () => chunks().then((scenes) => scenes.breakpointLoop),
		},
	],
	[
		"sentence_buffer_size",
		{
			question: "How many neighbours are read together with each sentence?",
			loadScene: () => chunks().then((scenes) => scenes.sentenceBufferLoop),
		},
	],
	[
		"parent_chunk_characters",
		parentChunk("How much text around a match does the model read?"),
	],
	[
		"child_chunk_characters",
		parentChunk("How small is the piece that the search matches?"),
	],
	[
		"window_sentences",
		{
			question: "How many sentences around a match does the model read?",
			loadScene: () => chunks().then((scenes) => scenes.sentenceWindowLoop),
		},
	],
]);

export const LOOPED_CHUNKING_PARAMETERS: readonly string[] = [
	...CHUNKING_LOOPS.keys(),
];

/** The loop of one chunking parameter, named as the server names it. */
export function chunkingLoopOf({
	name,
	title,
}: {
	name: string;
	title: string;
}): ConceptLoop | undefined {
	const loop = CHUNKING_LOOPS.get(name);
	return loop && { ...loop, name: title };
}
