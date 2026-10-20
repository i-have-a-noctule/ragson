export interface VectorBarShape {
	count: number;
	minimumPercent: number;
	rangePercent: number;
	sampleStride: number;
}

export interface VectorBar {
	key: string;
	order: number;
	heightPercent: number;
}

export function vectorBars(text: string, shape: VectorBarShape): VectorBar[] {
	return Array.from({ length: shape.count }, (_, order) => {
		const sampledCode =
			text.charCodeAt(
				(order * shape.sampleStride) % Math.max(text.length, 1),
			) || 0;
		return {
			key: `bar-${order + 1}`,
			order,
			heightPercent: shape.minimumPercent + (sampledCode % shape.rangePercent),
		};
	});
}
