export function overlapWithPrevious(previous: string, current: string): number {
	const comparedLength = Math.min(previous.length, current.length);
	const combined = `${current.slice(0, comparedLength)}\u0000${previous.slice(previous.length - comparedLength)}`;
	const borderLengths = new Array<number>(combined.length).fill(0);
	for (let position = 1; position < combined.length; position += 1) {
		let candidate = borderLengths[position - 1];
		while (candidate > 0 && combined[position] !== combined[candidate]) {
			candidate = borderLengths[candidate - 1];
		}
		if (combined[position] === combined[candidate]) candidate += 1;
		borderLengths[position] = candidate;
	}
	return borderLengths[combined.length - 1] ?? 0;
}
