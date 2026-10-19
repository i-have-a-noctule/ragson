import { Fragment } from 'react';
import { formatPercent } from '@/lib/format';
import type { EvaluationCase, StrategyName, StrategyRun } from '@/lib/schemas';
import { strategyInfo } from '@/lib/strategies';

const CORRECTNESS_THRESHOLD = 0.5;
const UNCATEGORIZED_LABEL = 'Uncategorized';
const QUESTION_COLUMN_COUNT = 1;

interface CaseVerdictRow {
	case: EvaluationCase;
	category?: string | null;
	runs: StrategyRun[];
}

interface CaseVerdictTableProps {
	strategies: StrategyName[];
	indexIds: string[];
	rows: CaseVerdictRow[];
	groupByCategory?: boolean;
}

function CaseVerdict({ run }: { run: StrategyRun | undefined }) {
	const evaluation = run?.evaluation ?? null;
	if (!evaluation) return <span className="muted">Not scored</span>;
	const correctness = evaluation.reference_metrics.correctness_probability ?? null;
	const correctnessText =
		correctness === null
			? ''
			: ` · ${correctness >= CORRECTNESS_THRESHOLD ? 'correct' : 'incorrect'} (${formatPercent(correctness)})`;
	return (
		<span className="check-result" data-status={evaluation.passed ? 'passed' : 'failed'}>
			{evaluation.passed ? 'Passed' : 'Failed'}
			{correctnessText}
		</span>
	);
}

const categoryOf = (row: CaseVerdictRow) => row.category ?? null;

function compareCategories(first: CaseVerdictRow, second: CaseVerdictRow) {
	const firstCategory = categoryOf(first);
	const secondCategory = categoryOf(second);
	if (firstCategory === secondCategory) return 0;
	if (firstCategory === null) return 1;
	if (secondCategory === null) return -1;
	return firstCategory.localeCompare(secondCategory);
}

const startsCategory = (rows: CaseVerdictRow[], rowIndex: number) =>
	rowIndex === 0 || categoryOf(rows[rowIndex - 1]) !== categoryOf(rows[rowIndex]);

interface VerdictColumn {
	strategy: StrategyName;
	indexId: string;
}

export function CaseVerdictTable({ strategies, indexIds, rows, groupByCategory = false }: CaseVerdictTableProps) {
	const orderedRows = groupByCategory ? [...rows].sort(compareCategories) : rows;
	const columns: VerdictColumn[] = strategies.flatMap((strategy) => indexIds.map((indexId) => ({ strategy, indexId })));
	const comparesIndexes = indexIds.length > 1;
	return (
		<div className="table-scroll">
			<table className="scoreboard">
				<caption className="sr-only">Check verdict and correctness per question and architecture</caption>
				<thead>
					<tr>
						<th scope="col" className="sticky-col">
							Question
						</th>
						{columns.map(({ strategy, indexId }) => (
							<th key={`${strategy}|${indexId}`} scope="col">
								{strategyInfo(strategy).shortLabel}
								{comparesIndexes && <span className="index-chip">{indexId}</span>}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{orderedRows.map((row, rowIndex) => (
						<Fragment key={row.case.case_id}>
							{groupByCategory && startsCategory(orderedRows, rowIndex) && (
								<tr className="category-row">
									<th colSpan={columns.length + QUESTION_COLUMN_COUNT} scope="rowgroup">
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
											run={row.runs.find((run) => run.strategy === strategy && run.index_id === indexId)}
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
