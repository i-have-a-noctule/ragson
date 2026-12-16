import type { DraftTreeNode } from "./draft-tree";
import type { ChunkerName, DocumentOutline } from "./knowledge-base-types";

export const SEMANTIC_PREVIEW_NOTICE =
	"Semantic chunking embeds every sentence to find where the topic changes, so the chunks of the whole knowledge base are counted during the build. Open a document to see its real chunks.";

/** Semantic chunking counts its chunks only for the open document, never for the whole tree. */
export const countsAreDeferred = (chunker: ChunkerName): boolean =>
	chunker === "semantic";

/** One document of the chunk explorer, laid out in its tree by its path. */
export interface ExplorerDocument {
	path: string;
	title: string;
	characters: number;
	/** Unknown for semantic chunking until the document is opened. */
	chunks: number | null;
}

export const explorerDocumentsOf = (
	outline: readonly DocumentOutline[],
): ExplorerDocument[] =>
	outline.map((document) => ({
		path: document.concept_path,
		title: document.title,
		characters: document.characters,
		chunks: document.chunks,
	}));

/** The paths in the order the tree shows them, so the arrows walk the list the reader sees. */
export const treeOrderOf = <Entry extends { path: string }>(
	nodes: readonly DraftTreeNode<Entry>[],
): string[] =>
	nodes.flatMap((node) =>
		node.kind === "folder" ? treeOrderOf(node.children) : [node.entry.path],
	);

/** The document `offset` places away in `paths`, or null past either end. */
export function steppedPath(
	paths: readonly string[],
	current: string | null,
	offset: number,
): string | null {
	const position = current === null ? -1 : paths.indexOf(current);
	if (position === -1) return paths[0] ?? null;
	return paths[position + offset] ?? null;
}

/** The folders that hold a path, outermost first, so the tree can open them. */
export function foldersOf(path: string): string[] {
	const segments = path.split("/").slice(0, -1);
	return segments.map((_, depth) => segments.slice(0, depth + 1).join("/"));
}

/** The documents whose path or title holds the text, in any case. */
export function documentsMatching(
	documents: readonly ExplorerDocument[],
	text: string,
): ExplorerDocument[] {
	const wanted = text.trim().toLowerCase();
	return documents.filter(({ path, title }) =>
		`${path} ${title}`.toLowerCase().includes(wanted),
	);
}

/** The chunks of every document under a folder; null when one of them is not counted yet. */
export function chunksUnder(
	nodes: readonly DraftTreeNode<ExplorerDocument>[],
): number | null {
	let total = 0;
	for (const node of nodes) {
		const chunks =
			node.kind === "folder" ? chunksUnder(node.children) : node.entry.chunks;
		if (chunks === null) return null;
		total += chunks;
	}
	return total;
}

/** A map of more segments than this has no segment wide enough to read or to click. */
export const MAX_MAPPED_CHUNKS = 60;

/** The chunk at the top of the viewer: the last one whose start is above the reading line. */
export function chunkAtLine(tops: readonly number[], line: number): number {
	let current = 0;
	tops.forEach((top, position) => {
		if (top <= line) current = position;
	});
	return current;
}
