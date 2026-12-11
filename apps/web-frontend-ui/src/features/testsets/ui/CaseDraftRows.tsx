import { useId } from "react";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/IconButton";
import {
	CircleCheckIcon,
	DocumentIcon,
	ListIcon,
	MessageSquareIcon,
	PlusIcon,
	TagIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import {
	type CaseDraftField,
	type CaseDraftProblem,
	type CaseDraftRow,
	emptyCaseDraftRow,
	isBlankCaseDraftRow,
} from "../model/case-drafts";
import { CategorySelect } from "./CategorySelect";

const ANSWER_ROWS = 2;

const questionFieldId = (key: string) => `case-draft-question-${key}`;

interface CaseDraftRowsProps {
	rows: CaseDraftRow[];
	problems: CaseDraftProblem[];
	disabled: boolean;
	onRowsChange: (rows: CaseDraftRow[]) => void;
}

/** Cases typed one row at a time in the New testset drawer, the same fields as the case grid. */
export function CaseDraftRows({
	rows,
	problems,
	disabled,
	onRowsChange,
}: CaseDraftRowsProps) {
	const titleId = useId();
	const filledCount = rows.filter((row) => !isBlankCaseDraftRow(row)).length;
	const isInvalid = (key: string, field: CaseDraftField) =>
		problems.some((problem) => problem.key === key && problem.field === field);
	const change = (key: string, patch: Partial<CaseDraftRow>) =>
		onRowsChange(
			rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
		);
	const addRow = () => {
		const key = crypto.randomUUID();
		onRowsChange([...rows, emptyCaseDraftRow(key)]);
		requestAnimationFrame(() =>
			document.getElementById(questionFieldId(key))?.focus(),
		);
	};

	return (
		<section className="case-drafts" aria-labelledby={titleId}>
			<h3 className="field-label" id={titleId}>
				<ListIcon className="field-label-icon" aria-hidden="true" />
				Cases
				<span className="tag">{formatInt(filledCount)}</span>
			</h3>
			<p className="hint">
				Type each case here, or add them later in the case grid. A blank case is
				skipped.
			</p>
			<ol className="case-draft-list">
				{rows.map((row, position) => {
					const caseNumber = position + 1;
					return (
						<li key={row.key} className="case-draft">
							<span className="case-draft-number" aria-hidden="true">
								{caseNumber}
							</span>
							<div className="case-draft-fields">
								<div className="field">
									<Label
										htmlFor={questionFieldId(row.key)}
										icon={MessageSquareIcon}
									>
										Question
									</Label>
									<Textarea
										id={questionFieldId(row.key)}
										rows={ANSWER_ROWS}
										value={row.question}
										disabled={disabled}
										aria-invalid={isInvalid(row.key, "question") || undefined}
										placeholder="What a user asks the knowledge base"
										onChange={(event) =>
											change(row.key, { question: event.target.value })
										}
									/>
								</div>
								<div className="field">
									<Label
										htmlFor={`case-draft-answer-${row.key}`}
										icon={CircleCheckIcon}
									>
										Expected answer
									</Label>
									<Textarea
										id={`case-draft-answer-${row.key}`}
										rows={ANSWER_ROWS}
										value={row.expectedAnswer}
										disabled={disabled}
										aria-invalid={
											isInvalid(row.key, "expectedAnswer") || undefined
										}
										placeholder="The answer a correct architecture gives"
										onChange={(event) =>
											change(row.key, { expectedAnswer: event.target.value })
										}
									/>
								</div>
								<div className="case-draft-meta">
									<div className="field">
										<Label
											htmlFor={`case-draft-category-${row.key}`}
											icon={TagIcon}
										>
											Category
										</Label>
										<CategorySelect
											id={`case-draft-category-${row.key}`}
											value={row.category}
											label={`Category of case ${caseNumber}`}
											disabled={disabled}
											onChange={(category) => change(row.key, { category })}
										/>
									</div>
									<div className="field">
										<Label
											htmlFor={`case-draft-sources-${row.key}`}
											icon={DocumentIcon}
										>
											Source paths
										</Label>
										<Input
											id={`case-draft-sources-${row.key}`}
											value={row.sourcePaths}
											disabled={disabled}
											placeholder="policies/leave.md, policies/holidays.md"
											onChange={(event) =>
												change(row.key, { sourcePaths: event.target.value })
											}
										/>
									</div>
								</div>
							</div>
							<IconButton
								icon={XIcon}
								label={`Remove case ${caseNumber}`}
								disabled={disabled || rows.length === 1}
								onClick={() =>
									onRowsChange(rows.filter((each) => each.key !== row.key))
								}
							/>
						</li>
					);
				})}
			</ol>
			<Button
				type="button"
				variant="secondary"
				className="case-draft-add"
				disabled={disabled}
				onClick={addRow}
			>
				<PlusIcon size={14} aria-hidden="true" />
				Add case
			</Button>
		</section>
	);
}
