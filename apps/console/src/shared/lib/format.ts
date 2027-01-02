export const MILLISECONDS_PER_SECOND = 1000;
const SECONDS_DECIMAL_PLACES = 2;
const SCORE_DECIMAL_PLACES = 3;
const PERCENT = 100;
const PERCENT_DECIMAL_PLACES = 0;

const integerFormat = new Intl.NumberFormat("en-US");
const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
	dateStyle: "medium",
	timeStyle: "short",
});

export const formatInt = (count: number) => integerFormat.format(count);

export const formatDate = (isoTimestamp: string) =>
	dateFormat.format(new Date(isoTimestamp));

export const formatDateTime = (isoTimestamp: string) =>
	dateTimeFormat.format(new Date(isoTimestamp));

export const formatSeconds = (milliseconds: number) =>
	`${(milliseconds / MILLISECONDS_PER_SECOND).toFixed(SECONDS_DECIMAL_PLACES)} s`;

export const formatMs = (milliseconds: number) =>
	`${integerFormat.format(Math.round(milliseconds))} ms`;

export const formatPercent = (fraction: number) =>
	`${(fraction * PERCENT).toFixed(PERCENT_DECIMAL_PLACES)}%`;

export const formatScore = (
	score: number,
	decimalPlaces = SCORE_DECIMAL_PLACES,
) => score.toFixed(decimalPlaces);

export function formatDetailValue(detailValue: unknown): string {
	if (Array.isArray(detailValue))
		return detailValue.map(formatDetailValue).join(", ");
	if (typeof detailValue === "object" && detailValue !== null)
		return JSON.stringify(detailValue);
	return String(detailValue);
}

const BYTES_PER_MEGABYTE = 1_000_000;
const BYTES_PER_GIGABYTE = 1_000_000_000;
const GIGABYTE_DECIMAL_PLACES = 1;

export function formatBytes(byteCount: number): string {
	if (byteCount >= BYTES_PER_GIGABYTE)
		return `${(byteCount / BYTES_PER_GIGABYTE).toFixed(GIGABYTE_DECIMAL_PLACES)} GB`;
	return `${integerFormat.format(Math.round(byteCount / BYTES_PER_MEGABYTE))} MB`;
}

const COST_DECIMAL_PLACES = 4;
export const UNREPORTED_COST_LABEL = "Not reported";
export const ESTIMATED_COST_LABEL = "API price";

/** Marks an amount that a plan covers: the API price of its tokens, which the user did not pay. */
export const estimated = (amount: string, isEstimated: boolean) =>
	isEstimated ? `≈ ${amount}` : amount;

export const formatCost = (
	costUsd: number | null | undefined,
	isEstimated = false,
) =>
	typeof costUsd === "number"
		? estimated(`$${costUsd.toFixed(COST_DECIMAL_PLACES)}`, isEstimated)
		: UNREPORTED_COST_LABEL;
