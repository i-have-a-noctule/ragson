import { MessageSquare } from "lucide-react";
import { Fragment } from "react";
import { categoryLabel } from "@/features/datasets";
import { type StrategyName, strategyInfo } from "@/features/strategies";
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
import type { CaseVerdictRow, StrategyRun } from "../model/experiment-types";

const UNCATEGORIZED_LABEL = "Uncategorized";
const QUESTION_COLUMN_COUNT = 1;

interface CaseVerdictTableProps {
	strategies: StrategyName[];
	indexIds: string[];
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

interface VerdictColumn {
	strategy: StrategyName;
	indexId: string;
}

export function CaseVerdictTable({
	strategies,
	indexIds,
	rows,
	groupByCategory = false,
}: CaseVerdictTableProps) {
	const orderedRows = groupByCategory ? orderByCategory(rows) : rows;
	const columns: VerdictColumn[] = strategies.flatMap((strategy) =>
		indexIds.map((indexId) => ({ strategy, indexId })),
	);
	const comparesIndexes = indexIds.length > 1;
	return (
		<Table containerClassName="table-scroll-capped">
			<caption className="sr-only">
				Check verdict and correctness per question and architecture
			</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" className="sticky-col" icon={MessageSquare}>
						Question
					</TableHead>
					{columns.map(({ strategy, indexId }) => (
						<TableHead key={`${strategy}|${indexId}`} scope="col">
							{strategyInfo(strategy).shortLabel}
							{comparesIndexes && <span className="index-chip">{indexId}</span>}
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
									colSpan={columns.length + QUESTION_COLUMN_COUNT}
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
							{columns.map(({ strategy, indexId }) => (
								<TableCell key={`${strategy}|${indexId}`}>
									<CaseVerdict
										run={row.runs.find(
											(run) =>
												run.strategy === strategy && run.index_id === indexId,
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
