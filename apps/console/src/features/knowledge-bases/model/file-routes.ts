import type {
	BundleComposerName,
	DraftFileOutcome,
	DraftTreeEntry,
	FileRoute,
	FileRouteName,
} from "./knowledge-base-draft-types";
import { composerLabel } from "./organisers";

/** A route from the server, or the group of files whose format no route reads. */
export type FileRouteGroupName = FileRouteName | "unsupported";

export interface FileRouteGroup<Item> {
	route: FileRouteGroupName;
	items: Item[];
}

interface RouteCopy {
	label: string;
	summary: string;
	steps: readonly string[];
	storedIn: string;
	agentAccess: string;
}

const ROUTE_ORDER: readonly FileRouteGroupName[] = [
	"documents",
	"tables",
	"images",
	"unsupported",
];

const DOCUMENTS_COPY: RouteCopy = {
	label: "Documents",
	summary:
		"Kept exactly as uploaded. A Markdown parse is made for the preview and the indexes.",
	steps: [
		"Kept exactly as you uploaded it.",
		"Parsed to Markdown for the preview and the indexes.",
		"The organiser you choose puts it in a folder and writes its metadata.",
	],
	storedIn: "The original in the knowledge base, its chunks in each index",
	agentAccess: "Search finds its chunks. Just grep reads the whole text.",
};

const TABLES_COPY: RouteCopy = {
	label: "Tables",
	summary:
		"Kept exactly as uploaded and parsed to Markdown. Each index chooses how it reads the tables.",
	steps: [
		"Kept exactly as you uploaded it.",
		"Parsed to Markdown tables, one per sheet.",
		"Each index reads them as table profiles with SQL, or as rows of text.",
	],
	storedIn: "The original in the knowledge base, the tables in each index",
	agentAccess:
		"Chosen by the index: SQL on the rows, or search on rows as text.",
};

const IMAGES_COPY: RouteCopy = {
	label: "Images",
	summary:
		"Kept exactly as uploaded, with a metadata file. A parser that reads images, such as Docling or a vision model, turns them into text.",
	steps: [
		"Kept exactly as you uploaded it.",
		"Read by the document parser you choose. The text layer parser skips it.",
	],
	storedIn: "The original in the knowledge base, its text in each index",
	agentAccess: "Search finds its text once a parser has read it.",
};

const UNSUPPORTED_COPY: RouteCopy = {
	label: "Not supported",
	summary: "The server cannot read these formats. Remove them to continue.",
	steps: [],
	storedIn: "Nothing",
	agentAccess: "Nothing to read.",
};

const ROUTE_COPY: Record<FileRouteGroupName, RouteCopy> = {
	documents: DOCUMENTS_COPY,
	tables: TABLES_COPY,
	images: IMAGES_COPY,
	unsupported: UNSUPPORTED_COPY,
};

export const routeCopy = (route: FileRouteGroupName): RouteCopy =>
	ROUTE_COPY[route];

export const extensionOf = (fileName: string) =>
	fileName.includes(".") ? (fileName.split(".").pop() ?? "").toLowerCase() : "";

export function routeOfFile(
	fileName: string,
	routes: readonly FileRoute[],
): FileRouteGroupName {
	const extension = extensionOf(fileName);
	return (
		routes.find((route) => route.extensions.includes(extension))?.name ??
		"unsupported"
	);
}

/** Groups items by the route of their file name, in route order, without empty groups. */
export function groupByRoute<Item>(
	items: readonly Item[],
	fileNameOf: (item: Item) => string,
	routes: readonly FileRoute[],
): FileRouteGroup<Item>[] {
	return ROUTE_ORDER.map((route) => ({
		route,
		items: items.filter(
			(item) => routeOfFile(fileNameOf(item), routes) === route,
		),
	})).filter((group) => group.items.length > 0);
}

/** The distinct extensions of the files, upper case, in the order they first appear. */
export const formatLabels = (fileNames: readonly string[]) => [
	...new Set(
		fileNames
			.map(extensionOf)
			.filter(Boolean)
			.map((extension) => extension.toUpperCase()),
	),
];

export const countLabel = (count: number, noun: string) =>
	`${count} ${noun}${count === 1 ? "" : "s"}`;

export const NOT_BUILT_YET = "Known when the bundle is built.";
const KEPT_WITHOUT_PREVIEW = "Kept as uploaded, with no text preview.";

/** What the server made of one uploaded file, in one sentence. */
export function outcomeSummary(
	outcome: DraftFileOutcome,
	isBundleBuilt: boolean,
): string {
	if (outcome.duplicate_of)
		return `Same content as ${outcome.duplicate_of}, so it is left out.`;
	if (outcome.status === "failed")
		return `${outcome.error ?? "It could not be converted."} ${KEPT_WITHOUT_PREVIEW}`;
	if (outcome.status === "skipped")
		return `${outcome.limitation_message ?? "Not converted."} ${KEPT_WITHOUT_PREVIEW}`;
	if (!isBundleBuilt) return NOT_BUILT_YET;
	return outcome.asset_path
		? `Kept as uploaded in ${outcome.asset_path}.`
		: "Kept as uploaded.";
}

/** How the agent reads one uploaded file. */
export function outcomeAgentAccess(
	outcome: DraftFileOutcome,
	route: FileRouteGroupName,
): string {
	const isRead = outcome.status === "converted" && !outcome.duplicate_of;
	return isRead ? routeCopy(route).agentAccess : "Nothing to read.";
}

/** How a route was handled, in a few words. */
export function handledAs(
	route: FileRouteGroupName,
	composer: BundleComposerName | null | undefined,
): string {
	switch (route) {
		case "documents":
			return composer
				? `Kept as uploaded, organised by ${composerLabel(composer)}`
				: "Kept as uploaded";
		case "tables":
			return "Kept as uploaded, read by each index";
		case "images":
			return "Kept as uploaded, read only by a parser with OCR";
		case "unsupported":
			return "Not supported";
	}
}

/** The routes of the originals in the bundle, which decide what its tools can read. */
export const assetRoutesOf = (
	entries: readonly DraftTreeEntry[],
	routes: readonly FileRoute[],
): ReadonlySet<FileRouteGroupName> =>
	new Set(
		entries
			.filter((entry) => entry.kind === "asset")
			.map((entry) => routeOfFile(entry.path, routes)),
	);

/** Whether an original of the bundle is a spreadsheet, so an index has a table strategy to choose. */
export const holdsSpreadsheetAsset = (
	entries: readonly DraftTreeEntry[],
	routes: readonly FileRoute[],
): boolean =>
	hasSpreadsheet(
		entries
			.filter((entry) => entry.kind === "asset")
			.map((entry) => entry.path),
		routes,
	);

/** Whether any of these files is a spreadsheet, so an index has a table strategy to choose. */
export const hasSpreadsheet = (
	fileNames: readonly string[],
	routes: readonly FileRoute[],
): boolean =>
	fileNames.some((fileName) => routeOfFile(fileName, routes) === "tables");
