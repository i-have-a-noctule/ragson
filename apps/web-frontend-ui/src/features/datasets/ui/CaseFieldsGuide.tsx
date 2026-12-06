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

interface CaseFieldsGuideProps {
	/** Shows each field's CSV column name, for the file import. */
	showsColumns: boolean;
}

/** What one test case holds: the fields of the case grid, and the CSV columns that fill them. */
export function CaseFieldsGuide({ showsColumns }: CaseFieldsGuideProps) {
	const titleId = useId();
	const shownColumns = showsColumns
		? CASE_COLUMNS
		: CASE_COLUMNS.filter((column) => CASE_FIELDS[column].isInCaseGrid);
	return (
		<section className="case-fields" aria-labelledby={titleId}>
			<h3 className="field-label" id={titleId}>
				<CircleCheck className="field-label-icon" aria-hidden="true" />
				{showsColumns ? "Columns of the file" : "What each case holds"}
			</h3>
			<ul className="case-field-list">
				{shownColumns.map((column) => {
					const field = CASE_FIELDS[column];
					const Icon = FIELD_ICONS[column];
					const hint = showsColumns ? field.csvHint : field.caseGridHint;
					return (
						<li key={column} className="case-field">
							<Icon className="case-field-icon" aria-hidden="true" />
							<span className="case-field-name">
								{showsColumns ? <code>{column}</code> : field.label}
								{field.isRequired ? (
									<span className="tag tag-active">Required</span>
								) : (
									<span className="case-field-optional">Optional</span>
								)}
							</span>
							<span className="case-field-description">
								{field.description}
								{hint && ` ${hint}`}
							</span>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
