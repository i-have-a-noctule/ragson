export const matchesQuery = (text: string, query: string) =>
	text.toLowerCase().includes(query.trim().toLowerCase());
