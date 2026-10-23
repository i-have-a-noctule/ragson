// Model listings carry no release dates, so recency is read from the id: its version number
// (gpt-5.1, qwen3.8, claude-opus-4-5), then a date stamp (20250929, 08-2024, 2411).
// Sizes such as 70b, 2.4t or 8x7b are not versions.
const DATE_STAMPS: readonly {
	pattern: RegExp;
	toNumber: (parts: string[]) => number;
}[] = [
	{
		pattern: /(20\d{2})-?(0[1-9]|1[0-2])-?([0-2]\d|3[01])(?!\d)/,
		toNumber: ([year, month, day]) => Number(`${year}${month}${day}`),
	},
	{
		pattern: /(?<!\d)(0[1-9]|1[0-2])-(20\d{2})(?!\d)/,
		toNumber: ([month, year]) => Number(`${year}${month}00`),
	},
	{
		pattern: /(?<![\d.])(2\d)(0[1-9]|1[0-2])(?![\d.])/,
		toNumber: ([year, month]) => Number(`20${year}${month}00`),
	},
];
const VERSION =
	/(?<![\d.])(\d{1,2}(?:[.-]\d{1,2})*)(?![\d.]|[bkmt](?![a-z])|x\d)/;
const VERSION_PART_SEPARATOR = /[.-]/;
const VARIANT_SUFFIX = /:.*$/;
const MISSING_VERSION_PART = -1;

interface Recency {
	version: number[];
	dateStamp: number;
}

function recencyOf(modelId: string): Recency {
	let name = (modelId.toLowerCase().split("/").pop() ?? "").replace(
		VARIANT_SUFFIX,
		"",
	);
	let dateStamp = 0;
	for (const { pattern, toNumber } of DATE_STAMPS) {
		const dateMatch = pattern.exec(name);
		if (!dateMatch) continue;
		dateStamp = toNumber(dateMatch.slice(1));
		name = name.replace(dateMatch[0], "");
		break;
	}
	const versionMatch = VERSION.exec(name);
	return {
		version: versionMatch
			? versionMatch[1].split(VERSION_PART_SEPARATOR).map(Number)
			: [],
		dateStamp,
	};
}

function compareVersions(first: number[], second: number[]): number {
	const length = Math.max(first.length, second.length);
	for (let position = 0; position < length; position += 1) {
		const difference =
			(first[position] ?? MISSING_VERSION_PART) -
			(second[position] ?? MISSING_VERSION_PART);
		if (difference !== 0) return difference;
	}
	return 0;
}

export function compareNewestFirst(firstId: string, secondId: string): number {
	const first = recencyOf(firstId);
	const second = recencyOf(secondId);
	return (
		compareVersions(second.version, first.version) ||
		second.dateStamp - first.dateStamp ||
		firstId.localeCompare(secondId)
	);
}
