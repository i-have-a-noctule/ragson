import { MessageSquare } from "lucide-react";
import { Fragment } from "react";
import { categoryLabel } from "@/features/datasets";
import {
	strategyShortLabelOf,
	useStrategyDirectory,
} from "@/features/strategies";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	caseVerdictOf,
	categoryOf,
	orderByCategory,
	startsCategory,
} from "../model/case-verdicts";
import type {
	CaseVerdictRow,
	Contender,
	StrategyRun,
} from "../model/experiment-types";
import { contenderLabel } from "../model/tournament";

const UNCATEGORIZED_LABEL = "Uncategorized";
const QUESTION_COLUMN_COUNT = 1;

interface CaseVerdictTableProps {
	contenders: Contender[];
	rows: CaseVerdictRow[];
	groupByCategory?: boolean;
}

function CaseVerdict({ run }: { run: StrategyRun | undefined }) {
	const verdict = caseVerdictOf(run);
	if (verdict.kind === "unscored")
		return <span className="muted">Not scored</span>;
	return (
		<span
			className="check-result"
			data-status={verdict.passed ? "passed" : "failed"}
		>
			{verdict.label}
		</span>
	);
}

export function CaseVerdictTable({
	contenders,
	rows,
	groupByCategory = false,
}: CaseVerdictTableProps) {
	const directory = useStrategyDirectory();
	const orderedRows = groupByCategory ? orderByCategory(rows) : rows;
	return (
		<Table containerClassName="table-scroll-capped">
			<caption className="sr-only">
				Check verdict and correctness per question and contender
			</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" className="sticky-col" icon={MessageSquare}>
						Question
					</TableHead>
					{contenders.map((contender, position) => (
						<TableHead
							key={contender.contender_id}
							scope="col"
							title={contenderLabel(contender, directory)}
						>
							<span className="mc-mono">{position + 1}</span>{" "}
							{strategyShortLabelOf(directory, contender.strategy)}
						</TableHead>
					))}
				</TableRow>
			</TableHeader>
			<TableBody>
				{orderedRows.map((row, rowIndex) => (
					<Fragment key={row.case.case_id}>
						{groupByCategory && startsCategory(orderedRows, rowIndex) && (
							<TableRow className="category-row">
								<TableHead
									colSpan={contenders.length + QUESTION_COLUMN_COUNT}
									scope="rowgroup"
								>
									{categoryLabel(categoryOf(row) ?? UNCATEGORIZED_LABEL)}
								</TableHead>
							</TableRow>
						)}
						<TableRow>
							<TableHead scope="row" className="sticky-col history-question">
								{row.case.question}
							</TableHead>
							{contenders.map((contender) => (
								<TableCell key={contender.contender_id}>
									<CaseVerdict
										run={row.runs.find(
											(run) => run.contender_id === contender.contender_id,
										)}
									/>
								</TableCell>
							))}
						</TableRow>
					</Fragment>
				))}
			</TableBody>
		</Table>
	);
}
