import { Fragment, useId } from "react";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	CASE_COLUMNS,
	CASE_FIELDS,
	type CaseColumn,
	REQUIRED_CASE_COLUMNS,
} from "../model/case-fields";

const OPTIONAL_CASE_COLUMNS = CASE_COLUMNS.filter(
	(column) => !CASE_FIELDS[column].isRequired,
);

function ColumnList({
	title,
	columns,
}: {
	title: string;
	columns: readonly CaseColumn[];
}) {
	const titleId = useId();
	return (
		<div className="case-field-group">
			<p className="case-field-group-title" id={titleId}>
				{title}
			</p>
			<dl className="case-field-list" aria-labelledby={titleId}>
				{columns.map((column) => {
					const field = CASE_FIELDS[column];
					return (
						<Fragment key={column}>
							<dt>
								<code>{column}</code>
							</dt>
							<dd>
								{field.description}
								{field.csvHint && ` ${field.csvHint}`}
							</dd>
						</Fragment>
					);
				})}
			</dl>
		</div>
	);
}

const codeList = (columns: readonly CaseColumn[]) =>
	columns.map((column, position) => (
		<Fragment key={column}>
			{position > 0 && (position === columns.length - 1 ? " and " : ", ")}
			<code>{column}</code>
		</Fragment>
	));

/**
 * The CSV columns of an imported file. One line says what the file must have; what each column
 * holds is reference, so it stays folded until someone opens it.
 */
export function CaseFieldsGuide() {
	return (
		<div className="case-fields">
			<p className="hint">
				The file needs the {codeList(REQUIRED_CASE_COLUMNS)} columns.{" "}
				{codeList(OPTIONAL_CASE_COLUMNS)} are optional.
			</p>
			<Collapsible>
				<CollapsibleTrigger>What each column holds</CollapsibleTrigger>
				<CollapsibleContent className="case-field-reference">
					<ColumnList title="Required" columns={REQUIRED_CASE_COLUMNS} />
					<ColumnList title="Optional" columns={OPTIONAL_CASE_COLUMNS} />
				</CollapsibleContent>
			</Collapsible>
		</div>
	);
}
