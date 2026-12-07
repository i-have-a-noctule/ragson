/** The shape every batch delete endpoint returns: what went, and why the others stayed. */
export interface BatchDeleteOutcome {
	deleted: readonly string[];
	failures: readonly { id: string; detail: string }[];
}

/** One sentence for the items a batch delete could not remove, or null when every item went. */
export function batchFailureMessage(
	outcome: BatchDeleteOutcome,
	nameOf: (id: string) => string,
): string | null {
	if (outcome.failures.length === 0) return null;
	const reasons = outcome.failures
		.map((failure) => `${nameOf(failure.id)}: ${failure.detail}`)
		.join("; ");
	const kept =
		outcome.failures.length === 1
			? "1 item was not deleted"
			: `${outcome.failures.length} items were not deleted`;
	return `${kept}. ${reasons}.`;
}
