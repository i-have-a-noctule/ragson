import { Fragment } from "react";
import { type StrategyName, strategyInfo } from "@/features/strategies";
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
		<div className="table-scroll">
			<table className="scoreboard">
				<caption className="sr-only">
					Check verdict and correctness per question and architecture
				</caption>
				<thead>
					<tr>
						<th scope="col" className="sticky-col">
							Question
						</th>
						{columns.map(({ strategy, indexId }) => (
							<th key={`${strategy}|${indexId}`} scope="col">
								{strategyInfo(strategy).shortLabel}
								{comparesIndexes && (
									<span className="index-chip">{indexId}</span>
								)}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{orderedRows.map((row, rowIndex) => (
						<Fragment key={row.case.case_id}>
							{groupByCategory && startsCategory(orderedRows, rowIndex) && (
								<tr className="category-row">
									<th
										colSpan={columns.length + QUESTION_COLUMN_COUNT}
										scope="rowgroup"
									>
										{categoryOf(row) ?? UNCATEGORIZED_LABEL}
									</th>
								</tr>
							)}
							<tr>
								<th scope="row" className="sticky-col history-question">
									{row.case.question}
								</th>
								{columns.map(({ strategy, indexId }) => (
									<td key={`${strategy}|${indexId}`}>
										<CaseVerdict
											run={row.runs.find(
												(run) =>
													run.strategy === strategy && run.index_id === indexId,
											)}
										/>
									</td>
								))}
							</tr>
						</Fragment>
					))}
				</tbody>
			</table>
		</div>
	);
}
