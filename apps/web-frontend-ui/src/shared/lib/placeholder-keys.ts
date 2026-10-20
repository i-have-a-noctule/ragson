export const placeholderKeys = (count: number) =>
	Array.from({ length: count }, (_, slot) => `placeholder-${slot + 1}`);
