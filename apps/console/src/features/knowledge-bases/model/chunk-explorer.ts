import type { DraftTreeNode } from "./draft-tree";
import type { DocumentOutline } from "./knowledge-base-types";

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
