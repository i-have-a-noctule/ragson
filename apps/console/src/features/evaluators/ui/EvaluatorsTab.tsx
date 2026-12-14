import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { formatDate, formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import {
	CalendarIcon,
	DocumentIcon,
	GaugeIcon,
	PencilIcon,
	ScaleIcon,
	TagIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { useDeleteEvaluators } from "../api/evaluator-mutations";
import { useEvaluators } from "../api/evaluator-queries";
import { useJudgePrompts } from "../api/judge-prompt-queries";
import {
	type EvaluatorRow,
	evaluatorRowsOf,
	isEditedJudgeRow,
	isSavedRow,
	rowSummaryOf,
	rowTypeOf,
} from "../model/evaluator-rows";

function RowName({ row }: { row: EvaluatorRow }) {
	return row.kind === "judge" ? (
		<DataTableRowLink
			to="/evals/judge/$criterion"
			params={{ criterion: row.id }}
		>
			{row.name}
		</DataTableRowLink>
	) : (
		<DataTableRowLink to="/evals/$evaluatorId" params={{ evaluatorId: row.id }}>
			{row.name}
		</DataTableRowLink>
	);
}

const EVALUATOR_COLUMNS: DataTableColumn<EvaluatorRow>[] = [
	{
		id: "name",
		header: "Name",
		icon: TagIcon,
		fill: true,
		sortValue: (row) => row.name,
		cell: (row) => (
			<>
				<span className="data-table-name" title={row.name}>
					<RowName row={row} />
					{isEditedJudgeRow(row) && (
						<span className="tag tag-changed">Changed</span>
					)}
				</span>
				<p className="data-table-meta" title={rowSummaryOf(row)}>
					{rowSummaryOf(row)}
				</p>
			</>
		),
	},
	{
		id: "type",
		header: "Type",
		icon: DocumentIcon,
		sortValue: rowTypeOf,
		cell: rowTypeOf,
	},
	{
		id: "updated",
		header: "Updated",
		icon: CalendarIcon,
		align: "end",
		firstDirection: "descending",
		sortValue: (row) => row.entry.updated_at ?? "",
		cell: (row) =>
			row.entry.updated_at ? (
				<span className="mc-mono" title={formatDateTime(row.entry.updated_at)}>
					{formatDate(row.entry.updated_at)}
				</span>
			) : null,
	},
];

/** The Evaluators tab of Evals: the judge criteria, then the built-in and the saved evaluators. */
export function EvaluatorsTab() {
	const navigate = useNavigate();
	const evaluators = useEvaluators();
	const judgePrompts = useJudgePrompts();
	const deleteEvaluators = useDeleteEvaluators();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const rows =
		evaluators.data && judgePrompts.data
			? evaluatorRowsOf(judgePrompts.data, evaluators.data.evaluators)
			: undefined;
	const loadError = evaluators.error ?? judgePrompts.error;
	const pendingStatus = rows ? "success" : "pending";
	const judgeCount = judgePrompts.data?.length ?? 0;
	const savedCount = rows?.filter(isSavedRow).length ?? 0;

	const remove = async (evaluatorIds: string[]) => {
		setFailureMessage(null);
		try {
			const result = await deleteEvaluators.mutateAsync(evaluatorIds);
			setFailureMessage(
				batchFailureMessage(
					result,
					(evaluatorId) =>
						rows?.find((row) => row.id === evaluatorId)?.name ?? evaluatorId,
				),
			);
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The evaluators could not be deleted."),
			);
		}
	};
	const edit = (row: EvaluatorRow) =>
		void (row.kind === "judge"
			? navigate({
					to: "/evals/judge/$criterion/edit",
					params: { criterion: row.id },
				})
			: navigate({
					to: "/evals/$evaluatorId/edit",
					params: { evaluatorId: row.id },
				}));

	return (
		<div className="evals-tab">
			{rows && (
				<StatTiles label="Evaluator totals">
					<StatTile
						icon={GaugeIcon}
						label="Judge criteria"
						value={formatInt(judgeCount)}
					/>
					<StatTile
						icon={DocumentIcon}
						label="Built in"
						value={formatInt(rows.length - judgeCount - savedCount)}
					/>
					<StatTile
						icon={TagIcon}
						label="Saved"
						value={formatInt(savedCount)}
					/>
				</StatTiles>
			)}
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<DataTable
				label="Evaluators"
				columns={EVALUATOR_COLUMNS}
				rows={rows}
				rowKey={(row) => `${row.kind}:${row.id}`}
				rowLabel={(row) => row.name}
				status={loadError ? "error" : pendingStatus}
				errorMessage={
					loadError
						? messageOf(loadError, "Could not load the evaluators.")
						: undefined
				}
				onRetry={() => {
					void evaluators.refetch();
					void judgePrompts.refetch();
				}}
				empty={
					<EmptyState icon={ScaleIcon} title="No evaluators">
						The judge and the built-in evaluators show here once the server
						answers.
					</EmptyState>
				}
				summary={
					rows
						? `${formatInt(judgeCount)} judge criteria, ${formatInt(rows.length - judgeCount)} evaluators`
						: null
				}
				rowActions={(row) =>
					row.kind === "judge" || isSavedRow(row) ? (
						<span className="data-table-row-actions">
							<IconButton
								icon={PencilIcon}
								label={`Edit ${row.name}`}
								onClick={() => edit(row)}
							/>
							{isSavedRow(row) && (
								<ConfirmButton
									icon={TrashIcon}
									variant="text"
									tone="danger"
									label={`Delete ${row.name}`}
									confirmLabel="Delete for good"
									confirmNote="Experiments that ran with it keep their copy."
									onConfirm={() => remove([row.id])}
								/>
							)}
						</span>
					) : null
				}
				selection={{
					isSelectable: isSavedRow,
					unselectableReason:
						"Judge criteria and built-in evaluators can not be deleted",
					actions: (selected, clear) => (
						<ConfirmButton
							variant="quiet"
							tone="danger"
							labelIcon={TrashIcon}
							label={`Delete ${formatInt(selected.length)}`}
							confirmLabel={`Delete ${formatInt(selected.length)} for good`}
							onConfirm={async () => {
								await remove(selected.map((row) => row.id));
								clear();
							}}
						/>
					),
				}}
			/>
		</div>
	);
}
