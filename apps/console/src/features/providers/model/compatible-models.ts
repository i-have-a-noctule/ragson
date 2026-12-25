import type { CredentialFieldView } from "./provider-types";

export const MODEL_USES = ["llm", "embedding", "rerank"] as const;
export type ModelUse = (typeof MODEL_USES)[number];

export const MODEL_USE_LABELS: Record<ModelUse, string> = {
	llm: "LLM",
	embedding: "Embedding",
	rerank: "Rerank",
};

/** The settings field that lists the ids of each type (mirrors MODEL_IDS_FIELD_BY_CAPABILITY). */
const MODEL_USE_FIELDS: Record<ModelUse, string> = {
	llm: "models",
	embedding: "embedding_models",
	rerank: "rerank_models",
};
const MODEL_PRICES_FIELD = "model_prices";

export const PRICE_KINDS = [
	"input",
	"output",
	"cacheRead",
	"cacheWrite",
] as const;
export type PriceKind = (typeof PRICE_KINDS)[number];

export const PRICE_LABELS: Record<PriceKind, string> = {
	input: "Input",
	output: "Output",
	cacheRead: "Cache read",
	cacheWrite: "Cache write",
};

const UNKNOWN_PRICE = "-";
const REQUIRED_PRICE_COUNT = 2;
const PRICE_PATTERN = /^\d+(\.\d+)?$/;
const PRICE_LINE = /^(.+?)\s*:\s*([\d.\s/-]+)$/;
const ENTRY_SEPARATOR = /[,\n]/;

type ModelPrices = Record<PriceKind, string>;

export interface CompatibleModelRow {
	rowId: string;
	modelId: string;
	/** Null for a saved price whose id is in no list. */
	use: ModelUse | null;
	prices: ModelPrices;
}

const NO_PRICES: ModelPrices = {
	input: "",
	output: "",
	cacheRead: "",
	cacheWrite: "",
};

export const emptyModelRow = (
	rowId: string,
	use: ModelUse,
): CompatibleModelRow => ({ rowId, modelId: "", use, prices: NO_PRICES });

/** The types that this provider keeps a list of ids for. */
export const modelUsesOf = (
	fields: readonly CredentialFieldView[],
): ModelUse[] =>
	MODEL_USES.filter((use) =>
		fields.some((field) => field.name === MODEL_USE_FIELDS[use]),
	);

export const isModelField = (field: CredentialFieldView): boolean =>
	field.kind === "model_list" || field.kind === "model_prices";

const entriesOf = (text: string | undefined): string[] =>
	(text ?? "")
		.split(ENTRY_SEPARATOR)
		.map((entry) => entry.trim())
		.filter(Boolean);

function savedPricesOf(text: string | undefined): Map<string, ModelPrices> {
	const pricesById = new Map<string, ModelPrices>();
	for (const entry of entriesOf(text)) {
		const [, modelId, priceText] = PRICE_LINE.exec(entry) ?? [];
		if (!modelId || !priceText) continue;
		const typed = priceText.split("/").map((price) => price.trim());
		const prices = { ...NO_PRICES };
		PRICE_KINDS.forEach((kind, position) => {
			const price = typed[position] ?? "";
			prices[kind] = price === UNKNOWN_PRICE ? "" : price;
		});
		pricesById.set(modelId, prices);
	}
	return pricesById;
}

export function modelRowsOf(
	settings: Record<string, string>,
): CompatibleModelRow[] {
	const pricesById = savedPricesOf(settings[MODEL_PRICES_FIELD]);
	const listedRows = MODEL_USES.flatMap((use) =>
		entriesOf(settings[MODEL_USE_FIELDS[use]]).map((modelId) => ({
			rowId: `${use}:${modelId}`,
			modelId,
			use,
			prices: pricesById.get(modelId) ?? NO_PRICES,
		})),
	);
	const listedIds = new Set(listedRows.map((row) => row.modelId));
	const unlistedRows = [...pricesById]
		.filter(([modelId]) => !listedIds.has(modelId))
		.map(([modelId, prices]) => ({
			rowId: `unlisted:${modelId}`,
			modelId,
			use: null,
			prices,
		}));
	return [...listedRows, ...unlistedRows];
}

const trimmedRow = (row: CompatibleModelRow): CompatibleModelRow => ({
	...row,
	modelId: row.modelId.trim(),
	prices: {
		input: row.prices.input.trim(),
		output: row.prices.output.trim(),
		cacheRead: row.prices.cacheRead.trim(),
		cacheWrite: row.prices.cacheWrite.trim(),
	},
});

const hasPrice = ({ prices }: CompatibleModelRow) =>
	PRICE_KINDS.some((kind) => prices[kind] !== "");

const isBlank = (row: CompatibleModelRow) =>
	row.modelId === "" && !hasPrice(row);

/** Input and output always show; the cache prices only up to the last known one. */
function priceTextOf(prices: ModelPrices): string {
	const values = PRICE_KINDS.map((kind) => prices[kind] || UNKNOWN_PRICE);
	const shownCount = Math.max(
		REQUIRED_PRICE_COUNT,
		...values.map((value, position) =>
			value === UNKNOWN_PRICE ? 0 : position + 1,
		),
	);
	return values.slice(0, shownCount).join(" / ");
}

/** Every model field of the connection; an empty one is "", which the request leaves out. */
export function settingsOfModelRows(
	rows: readonly CompatibleModelRow[],
): Record<string, string> {
	const filledRows = rows.map(trimmedRow).filter((row) => !isBlank(row));
	const idsOf = (use: ModelUse) =>
		filledRows
			.filter((row) => row.use === use)
			.map((row) => row.modelId)
			.join(", ");
	const priceTextById = new Map(
		filledRows
			.filter(hasPrice)
			.map((row) => [row.modelId, priceTextOf(row.prices)]),
	);
	return {
		[MODEL_USE_FIELDS.llm]: idsOf("llm"),
		[MODEL_USE_FIELDS.embedding]: idsOf("embedding"),
		[MODEL_USE_FIELDS.rerank]: idsOf("rerank"),
		[MODEL_PRICES_FIELD]: [...priceTextById]
			.map(([modelId, priceText]) => `${modelId}: ${priceText}`)
			.join("\n"),
	};
}

/** The saved text stays as it is until a row changes, so an old price format never reads as an edit. */
export function withModelRows(
	settings: Record<string, string>,
	rows: readonly CompatibleModelRow[],
): Record<string, string> {
	const edited = settingsOfModelRows(rows);
	const saved = settingsOfModelRows(modelRowsOf(settings));
	const isUnchanged = Object.keys(edited).every(
		(field) => edited[field] === saved[field],
	);
	return isUnchanged ? settings : { ...settings, ...edited };
}

function repeatedModelProblem(
	rows: readonly CompatibleModelRow[],
): string | null {
	for (const [position, row] of rows.entries()) {
		for (const earlier of rows.slice(0, position)) {
			if (earlier.modelId !== row.modelId) continue;
			if (earlier.use === row.use)
				return `${row.modelId} is in the list twice. Remove one of its rows.`;
			const hasTwoPrices =
				hasPrice(earlier) &&
				hasPrice(row) &&
				priceTextOf(earlier.prices) !== priceTextOf(row.prices);
			if (hasTwoPrices)
				return `${row.modelId} has two different prices. Type the same prices in both rows.`;
		}
	}
	return null;
}

/** The first problem as one sentence, or null. Blank rows are ignored. */
export function modelRowsProblem(
	rows: readonly CompatibleModelRow[],
): string | null {
	const trimmedRows = rows.map(trimmedRow);
	const unnamedPosition = trimmedRows.findIndex(
		(row) => row.modelId === "" && hasPrice(row),
	);
	if (unnamedPosition >= 0)
		return `Model ${unnamedPosition + 1} has a price but no model id. Type its id or remove the row.`;
	const filledRows = trimmedRows.filter((row) => !isBlank(row));
	const joined = filledRows.find((row) => ENTRY_SEPARATOR.test(row.modelId));
	if (joined)
		return `The model id "${joined.modelId}" holds a comma. Add one row for each model.`;
	const untyped = filledRows.find((row) => row.use === null && !hasPrice(row));
	if (untyped) return `Choose the type of ${untyped.modelId}.`;
	const repeated = repeatedModelProblem(filledRows);
	if (repeated) return repeated;
	for (const { modelId, prices } of filledRows) {
		const invalidKind = PRICE_KINDS.find(
			(kind) => prices[kind] !== "" && !PRICE_PATTERN.test(prices[kind]),
		);
		if (invalidKind)
			return `The ${PRICE_LABELS[invalidKind].toLowerCase()} price of ${modelId} must be a number such as 0.15.`;
	}
	return null;
}
