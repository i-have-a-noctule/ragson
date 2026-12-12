export interface FrontmatterField {
	key: string;
	value: string;
}

export interface BundleFileSections {
	frontmatter: FrontmatterField[];
	body: string;
}

const FENCE = "---";
const TOP_LEVEL_FIELD = /^([A-Za-z_][\w-]*):\s?(.*)$/;

function fieldsOf(lines: readonly string[]): FrontmatterField[] {
	const fields: FrontmatterField[] = [];
	for (const line of lines) {
		const field = TOP_LEVEL_FIELD.exec(line);
		const previous = fields.at(-1);
		if (field) fields.push({ key: field[1], value: field[2] });
		else if (previous && line.trim())
			previous.value = previous.value
				? `${previous.value}\n${line.trim()}`
				: line.trim();
	}
	return fields;
}

export function bundleFileSections(content: string): BundleFileSections {
	const lines = content.split(/\r?\n/);
	if (lines[0] !== FENCE) return { frontmatter: [], body: content };
	const closingLine = lines.indexOf(FENCE, 1);
	if (closingLine === -1) return { frontmatter: [], body: content };
	return {
		frontmatter: fieldsOf(lines.slice(1, closingLine)),
		body: lines
			.slice(closingLine + 1)
			.join("\n")
			.replace(/^\n+/, ""),
	};
}
