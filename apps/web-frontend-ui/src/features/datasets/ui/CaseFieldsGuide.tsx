import {
	CircleCheck,
	FileText,
	Hash,
	type LucideIcon,
	MessageSquare,
	Tag,
} from "lucide-react";
import { useId } from "react";
import {
	CASE_COLUMNS,
	CASE_FIELDS,
	type CaseColumn,
} from "../model/case-fields";

// The same icons as the case grid's column headers.
const FIELD_ICONS: Record<CaseColumn, LucideIcon> = {
	question: MessageSquare,
	expected_answer: CircleCheck,
	category: Tag,
	expected_source_paths: FileText,
	case_id: Hash,
};

/** The CSV columns of an imported file: what each one holds, and which ones are required. */
export function CaseFieldsGuide() {
	const titleId = useId();
	return (
		<section className="case-fields" aria-labelledby={titleId}>
			<h3 className="field-label" id={titleId}>
				<CircleCheck className="field-label-icon" aria-hidden="true" />
				Columns of the file
			</h3>
			<ul className="case-field-list">
				{CASE_COLUMNS.map((column) => {
					const field = CASE_FIELDS[column];
					const Icon = FIELD_ICONS[column];
					return (
						<li key={column} className="case-field">
							<Icon className="case-field-icon" aria-hidden="true" />
							<span className="case-field-name">
								<code>{column}</code>
								{field.isRequired ? (
									<span className="tag tag-active">Required</span>
								) : (
									<span className="case-field-optional">Optional</span>
								)}
							</span>
							<span className="case-field-description">
								{field.description}
								{field.csvHint && ` ${field.csvHint}`}
							</span>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
