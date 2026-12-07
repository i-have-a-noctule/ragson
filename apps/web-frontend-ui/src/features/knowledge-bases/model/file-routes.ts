import type {
	BundleComposerName,
	DraftFileOutcome,
	FileRoute,
	FileRouteName,
	TabularStrategy,
} from "./knowledge-base-draft-types";
import { composerLabel } from "./organisers";
import { TABULAR_STRATEGY_COPY } from "./tabular-strategy";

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
		"Converted to Markdown, split into sections and organised into concepts.",
	steps: [
		"Converted to Markdown.",
		"Split into sections at each heading.",
		"The organiser you choose groups the sections into concepts.",
	],
	storedIn: "Concepts in the search index",
	agentAccess: "Search finds the concepts. Agentic also reads them whole.",
};

const IMAGES_COPY: RouteCopy = {
	label: "Images",
	summary:
		"Kept with the upload but not read: text extraction (OCR) is not supported yet.",
	steps: ["Kept with the upload. Nothing is converted."],
	storedIn: "Only the upload",
	agentAccess: "Nothing to read.",
};

const UNSUPPORTED_COPY: RouteCopy = {
	label: "Not supported",
	summary: "The server cannot read these formats. Remove them to continue.",
	steps: [],
	storedIn: "Nothing",
	agentAccess: "Nothing to read.",
};

const TABLES_UNCHOSEN_COPY: RouteCopy = {
	label: "Tables",
	summary: "Read as tables. You choose how in the Organise step.",
	steps: [],
	storedIn: "Chosen in the Organise step",
	agentAccess: "Chosen in the Organise step",
};

/** The copy of a route. Tables read as the chosen strategy, or as not chosen yet. */
export function routeCopy(
	route: FileRouteGroupName,
	tabularStrategy: TabularStrategy | null = null,
): RouteCopy {
	switch (route) {
		case "documents":
			return DOCUMENTS_COPY;
		case "tables":
			return tabularStrategy
				? { ...TABULAR_STRATEGY_COPY[tabularStrategy], label: "Tables" }
				: TABLES_UNCHOSEN_COPY;
		case "images":
			return IMAGES_COPY;
		case "unsupported":
			return UNSUPPORTED_COPY;
	}
}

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

/**
 * What the server made of one uploaded file, in one sentence. Tables and concepts are known only
 * once the bundle is built, so until then a converted file says so.
 */
export function outcomeSummary(
	outcome: DraftFileOutcome,
	isBundleBuilt: boolean,
): string {
	if (outcome.duplicate_of)
		return `Same content as ${outcome.duplicate_of}, so it is left out.`;
	if (outcome.status === "failed")
		return outcome.error ?? "It could not be converted.";
	if (outcome.status === "skipped")
		return outcome.limitation_message ?? "Skipped.";
	if (!isBundleBuilt) return NOT_BUILT_YET;
	if (outcome.tables.length > 0)
		return `${countLabel(outcome.tables.length, "table")}: ${outcome.tables.join(", ")}`;
	const parts = [
		outcome.table_note,
		outcome.concepts ? countLabel(outcome.concepts, "concept") : null,
	].filter(Boolean);
	return parts.length > 0 ? parts.join(" ") : "No concept cites it.";
}

/** How the agent reads what one uploaded file became. */
export function outcomeAgentAccess(
	outcome: DraftFileOutcome,
	route: FileRouteGroupName,
	tabularStrategy: TabularStrategy | null,
	isBundleBuilt: boolean,
): string {
	const isRead = outcome.status === "converted" && !outcome.duplicate_of;
	if (!isRead) return "Nothing to read.";
	// A spreadsheet without a table is read as text, like a document.
	if (isBundleBuilt && route === "tables" && outcome.tables.length === 0)
		return DOCUMENTS_COPY.agentAccess;
	return routeCopy(route, tabularStrategy).agentAccess;
}

/** The strategy a route was built with, in a few words. */
export function handledAs(
	route: FileRouteGroupName,
	composer: BundleComposerName | null | undefined,
	tabularStrategy: TabularStrategy | null | undefined,
): string {
	switch (route) {
		case "documents":
			return composer
				? `Organised by ${composerLabel(composer)}`
				: "Organised into concepts";
		case "tables":
			return tabularStrategy
				? TABULAR_STRATEGY_COPY[tabularStrategy].label
				: "Read as tables";
		case "images":
			return "Not read";
		case "unsupported":
			return "Not supported";
	}
}

/** How the tables of these files are handled, or null when no file is a table. */
export const tableHandlingOf = (
	fileNames: readonly string[],
	routes: readonly FileRoute[],
	tabularStrategy: TabularStrategy | null | undefined,
): TabularStrategy | null =>
	tabularStrategy &&
	fileNames.some((fileName) => routeOfFile(fileName, routes) === "tables")
		? tabularStrategy
		: null;
