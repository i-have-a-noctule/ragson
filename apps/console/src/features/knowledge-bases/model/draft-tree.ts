import type { DraftTreeEntry } from "./knowledge-base-draft-types";

export type DraftTreeNode =
	| {
			kind: "folder";
			name: string;
			path: string;
			fileCount: number;
			children: DraftTreeNode[];
	  }
	| { kind: "file"; name: string; entry: DraftTreeEntry };

interface MutableFolder {
	name: string;
	path: string;
	folders: Map<string, MutableFolder>;
	files: DraftTreeEntry[];
}

export const ROOT_INDEX_PATH = "index.md";

const PATH_SEPARATOR = "/";

const emptyFolder = (name: string, path: string): MutableFolder => ({
	name,
	path,
	folders: new Map(),
	files: [],
});

function folderFor(root: MutableFolder, segments: string[]): MutableFolder {
	let folder = root;
	for (const segment of segments) {
		const path = folder.path
			? `${folder.path}${PATH_SEPARATOR}${segment}`
			: segment;
		const child = folder.folders.get(segment) ?? emptyFolder(segment, path);
		folder.folders.set(segment, child);
		folder = child;
	}
	return folder;
}

const byName = (first: { name: string }, second: { name: string }) =>
	first.name.localeCompare(second.name);

function fileCountOf(folder: MutableFolder): number {
	let count = folder.files.length;
	for (const child of folder.folders.values()) count += fileCountOf(child);
	return count;
}

function frozenChildren(folder: MutableFolder): DraftTreeNode[] {
	const folders: DraftTreeNode[] = [...folder.folders.values()]
		.sort(byName)
		.map((child) => ({
			kind: "folder",
			name: child.name,
			path: child.path,
			fileCount: fileCountOf(child),
			children: frozenChildren(child),
		}));
	const files: DraftTreeNode[] = folder.files
		.map((entry) => ({
			kind: "file" as const,
			name: entry.path.split(PATH_SEPARATOR).pop() ?? entry.path,
			entry,
		}))
		.sort(byName);
	return [...folders, ...files];
}

export function draftTreeOf(
	entries: readonly DraftTreeEntry[],
): DraftTreeNode[] {
	const root = emptyFolder("", "");
	for (const entry of entries) {
		const segments = entry.path.split(PATH_SEPARATOR);
		folderFor(root, segments.slice(0, -1)).files.push(entry);
	}
	return frozenChildren(root);
}

export function shownBundlePath(
	entries: readonly DraftTreeEntry[],
	chosenPath: string,
): string | null {
	const isChosenListed = entries.some((entry) => entry.path === chosenPath);
	return isChosenListed ? chosenPath : (entries[0]?.path ?? null);
}

/** The file a knowledge base opens on: its first uploaded file, else the root index. */
export function openingBundlePath(entries: readonly DraftTreeEntry[]): string {
	const uploaded = entries
		.filter((entry) => entry.kind === "asset")
		.map((entry) => entry.path)
		.sort((first, second) => first.localeCompare(second));
	return uploaded[0] ?? ROOT_INDEX_PATH;
}

export interface BundleFileCounts {
	total: number;
	documents: number;
	generated: number;
}

/**
 * The documents are the uploaded files when there are any (each gets a generated metadata file),
 * else the concepts of an imported bundle. The index and log files are always generated.
 */
export function bundleFileCounts(
	entries: readonly DraftTreeEntry[],
): BundleFileCounts {
	const assets = entries.filter((entry) => entry.kind === "asset").length;
	const concepts = entries.filter((entry) => entry.kind === "concept").length;
	const documents = assets > 0 ? assets : concepts;
	return {
		total: entries.length,
		documents,
		generated: entries.length - documents,
	};
}
