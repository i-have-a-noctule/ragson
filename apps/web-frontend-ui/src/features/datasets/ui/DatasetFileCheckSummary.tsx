import { Check } from "lucide-react";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import type { DatasetFileCheck, FileIssue } from "../model/dataset-file-check";

const countOf = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

function IssueList({
	issues,
	rowLabel,
}: {
	issues: FileIssue[];
	rowLabel: string;
}) {
	return (
		<ul className="file-issues scroll-visible">
			{issues.map((issue) => (
				<li key={`${issue.row}-${issue.message}`}>
					{issue.row !== null && (
						<span className="file-issue-row">
							{rowLabel} {issue.row}
						</span>
					)}
					{issue.message}
				</li>
			))}
		</ul>
	);
}

interface DatasetFileCheckSummaryProps {
	check: DatasetFileCheck;
	/** "Row" for a CSV file, where the header is row 1; "Case" for a JSON file. */
	rowLabel: string;
}

export function DatasetFileCheckSummary({
	check,
	rowLabel,
}: DatasetFileCheckSummaryProps) {
	if (check.errors.length)
		return (
			<Alert>
				<p className="file-check-title">
					Fix {countOf(check.errors.length, "problem", "problems")} before you
					import this file.
				</p>
				<IssueList issues={check.errors} rowLabel={rowLabel} />
			</Alert>
		);
	return (
		<div className="file-check" role="status">
			<p className="file-check-ready">
				<Check aria-hidden="true" />
				{countOf(check.caseCount, "case", "cases")} ready to import
			</p>
			{check.warnings.length > 0 && (
				<>
					<p className="hint">
						{countOf(check.warnings.length, "note", "notes")}. The file still
						imports.
					</p>
					<IssueList issues={check.warnings} rowLabel={rowLabel} />
				</>
			)}
		</div>
	);
}
