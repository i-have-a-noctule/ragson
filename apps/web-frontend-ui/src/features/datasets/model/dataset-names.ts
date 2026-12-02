const LEADING_SEPARATORS = /^[\s·:_-]+/u;

/** Drops the knowledge base name from a dataset name shown under that knowledge base's group. */
export function nameWithinGroup(
	datasetName: string,
	groupNames: readonly string[],
): string {
	for (const groupName of groupNames) {
		const hasPrefix =
			groupName.length > 0 &&
			datasetName.toLowerCase().startsWith(groupName.toLowerCase());
		if (!hasPrefix) continue;
		const remainder = datasetName.slice(groupName.length);
		const rest = remainder.replace(LEADING_SEPARATORS, "");
		if (rest && rest !== remainder)
			return rest.charAt(0).toUpperCase() + rest.slice(1);
	}
	return datasetName;
}
