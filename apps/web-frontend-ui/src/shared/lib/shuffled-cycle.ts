export type RandomSource = () => number;

function shuffled<T>(items: readonly T[], random: RandomSource): T[] {
	const order = [...items];
	for (let index = order.length - 1; index > 0; index -= 1) {
		const swapIndex = Math.floor(random() * (index + 1));
		[order[index], order[swapIndex]] = [order[swapIndex], order[index]];
	}
	return order;
}

function nextRound<T>(
	items: readonly T[],
	random: RandomSource,
	previous: T | undefined,
): T[] {
	const [first, ...others] = shuffled(items, random);
	const repeatsPrevious = others.length > 0 && first === previous;
	return repeatsPrevious ? [...others, first] : [first, ...others];
}

export function shuffledCycle<T>(
	items: readonly T[],
	random: RandomSource = Math.random,
): () => T {
	if (items.length === 0) throw new RangeError("shuffledCycle needs items");
	let round: T[] = [];
	let previous: T | undefined;
	return () => {
		if (round.length === 0) round = nextRound(items, random, previous);
		const [next, ...rest] = round;
		round = rest;
		previous = next;
		return next;
	};
}
