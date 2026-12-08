import { bundleFileSections } from "./bundle-file-sections";
import type {
	DraftFileContent,
	DraftTreeEntry,
} from "./knowledge-base-draft-types";
import { fileSizeLabel } from "./upload-limits";

export interface AssetFact {
	label: string;
	value: string;
}

export interface RelatedAsset {
	title: string;
	/** The path of the related original, as the tree lists it. */
	path: string;
}

export interface AssetFileView {
	title: string;
	description: string | null;
	facts: AssetFact[];
	summary: string | null;
	related: RelatedAsset[];
}

const RELATED_HEADING = "## Related";
const RELATED_LINK = /^- \[((?:[^\]\\]|\\.)*)\]\(([^)]+)\)$/;
const ESCAPED_LINK_CHARACTER = /\\([\\[\]])/g;
const QUOTED_ITEM = /"((?:[^"\\]|\\.)*)"/g;
const ESCAPED_CHARACTER = /\\(["\\])/g;
const METADATA_SUFFIX = /\.md$/;
const PATH_SEPARATOR = "/";

// The server writes every frontmatter string as a double-quoted YAML scalar (asset_writer.py).
const unquoted = (value: string) =>
	value.startsWith('"') && value.endsWith('"')
		? value.slice(1, -1).replace(ESCAPED_CHARACTER, "$1")
		: value;

const quotedItems = (value: string) =>
	[...value.matchAll(QUOTED_ITEM)].map((match) =>
		match[1].replace(ESCAPED_CHARACTER, "$1"),
	);

function resolvedPath(fromDirectory: string, link: string): string {
	const segments = fromDirectory ? fromDirectory.split(PATH_SEPARATOR) : [];
	for (const segment of link.split(PATH_SEPARATOR)) {
		if (segment === "..") segments.pop();
		else if (segment !== ".") segments.push(segment);
	}
	return segments.join(PATH_SEPARATOR);
}

const directoryOf = (path: string) =>
	path.split(PATH_SEPARATOR).slice(0, -1).join(PATH_SEPARATOR);

function relatedAssets(lines: readonly string[], assetPath: string) {
	return lines.flatMap((line) => {
		const link = RELATED_LINK.exec(line.trim());
		if (!link) return [];
		const metadataPath = resolvedPath(directoryOf(assetPath), link[2]);
		return [
			{
				title: link[1].replace(ESCAPED_LINK_CHARACTER, "$1"),
				path: metadataPath.replace(METADATA_SUFFIX, ""),
			},
		] satisfies RelatedAsset[];
	});
}

/** Splits the metadata file of an original into what the Files tab shows about it. */
export function assetFileView(
	content: DraftFileContent,
	entry: DraftTreeEntry,
): AssetFileView {
	const { frontmatter, body } = bundleFileSections(content.content);
	const fieldOf = (key: string) =>
		frontmatter.find((field) => field.key === key)?.value;
	const [summaryPart, relatedPart = ""] = body.split(RELATED_HEADING);
	const tags = quotedItems(fieldOf("tags") ?? "");
	const facts: AssetFact[] = [
		...(entry.concept_type
			? [{ label: "Type", value: entry.concept_type }]
			: []),
		...(entry.format ? [{ label: "Format", value: entry.format }] : []),
		...(entry.size_bytes != null
			? [{ label: "Size", value: fileSizeLabel(entry.size_bytes) }]
			: []),
		...(tags.length > 0 ? [{ label: "Tags", value: tags.join(", ") }] : []),
	];
	const description = unquoted(fieldOf("description") ?? "");
	return {
		title: unquoted(fieldOf("title") ?? "") || entry.title,
		description: description || null,
		facts,
		summary: summaryPart.trim() || null,
		related: relatedAssets(relatedPart.split("\n"), entry.path),
	};
}
