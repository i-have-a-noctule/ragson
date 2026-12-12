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
	PencilIcon,
	ScaleIcon,
	TagIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { useDeleteEvaluators } from "../api/evaluator-mutations";
import { useEvaluators } from "../api/evaluator-queries";
import {
	EVALUATOR_SOURCE_LABELS,
	isSavedEvaluator,
} from "../model/evaluator-form";
import type { EvaluatorEntry } from "../model/evaluator-types";

const EVALUATOR_COLUMNS: DataTableColumn<EvaluatorEntry>[] = [
	{
		id: "name",
		header: "Name",
		icon: TagIcon,
		fill: true,
		sortValue: (evaluator) => evaluator.name,
		cell: (evaluator) => (
			<>
				<span className="data-table-name" title={evaluator.name}>
					<DataTableRowLink
						to="/prompts/evaluators/$evaluatorId"
						params={{ evaluatorId: evaluator.evaluator_id }}
					>
						{evaluator.name}
					</DataTableRowLink>
				</span>
				<p
					className="data-table-meta"
					title={evaluator.description || evaluator.pass_criterion}
				>
					{evaluator.description || evaluator.pass_criterion}
				</p>
			</>
		),
	},
	{
		id: "source",
		header: "Source",
		icon: DocumentIcon,
		sortValue: (evaluator) => EVALUATOR_SOURCE_LABELS[evaluator.source],
		cell: (evaluator) => EVALUATOR_SOURCE_LABELS[evaluator.source],
	},
	{
		id: "updated",
		header: "Updated",
		icon: CalendarIcon,
		align: "end",
		firstDirection: "descending",
		sortValue: (evaluator) => evaluator.updated_at ?? "",
		cell: (evaluator) =>
			evaluator.updated_at ? (
				<span className="mc-mono" title={formatDateTime(evaluator.updated_at)}>
					{formatDate(evaluator.updated_at)}
				</span>
			) : null,
	},
];

/** The Evaluators tab of Prompts: built-in and saved evaluators, with their row actions. */
export function EvaluatorsTab() {
	const navigate = useNavigate();
	const evaluators = useEvaluators();
	const deleteEvaluators = useDeleteEvaluators();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const entries = evaluators.data?.evaluators;
	const savedCount = entries?.filter(isSavedEvaluator).length ?? 0;

	const remove = async (evaluatorIds: string[]) => {
		setFailureMessage(null);
		try {
			const result = await deleteEvaluators.mutateAsync(evaluatorIds);
			setFailureMessage(
				batchFailureMessage(
					result,
					(evaluatorId) =>
						entries?.find((evaluator) => evaluator.evaluator_id === evaluatorId)
							?.name ?? evaluatorId,
				),
			);
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The evaluators could not be deleted."),
			);
		}
	};

	return (
		<div className="section-stack">
			{entries && (
				<StatTiles label="Evaluator totals">
					<StatTile
						icon={ScaleIcon}
						label="Evaluators"
						value={formatInt(entries.length)}
					/>
					<StatTile
						icon={DocumentIcon}
						label="Built in"
						value={formatInt(entries.length - savedCount)}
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
				rows={entries}
				rowKey={(evaluator) => evaluator.evaluator_id}
				rowLabel={(evaluator) => evaluator.name}
				status={evaluators.status}
				errorMessage={
					evaluators.isError
						? messageOf(evaluators.error, "Could not load the evaluators.")
						: undefined
				}
				onRetry={() => void evaluators.refetch()}
				empty={
					<EmptyState icon={ScaleIcon} title="No evaluators">
						The built-in evaluators show here once the server answers.
					</EmptyState>
				}
				summary={entries ? `${formatInt(entries.length)} evaluators` : null}
				rowActions={(evaluator) =>
					isSavedEvaluator(evaluator) ? (
						<span className="data-table-row-actions">
							<IconButton
								icon={PencilIcon}
								label={`Edit ${evaluator.name}`}
								onClick={() =>
									void navigate({
										to: "/prompts/evaluators/$evaluatorId/edit",
										params: { evaluatorId: evaluator.evaluator_id },
									})
								}
							/>
							<ConfirmButton
								icon={TrashIcon}
								variant="text"
								tone="danger"
								label={`Delete ${evaluator.name}`}
								confirmLabel="Delete for good"
								confirmNote="Experiments that ran with it keep their copy."
								onConfirm={() => remove([evaluator.evaluator_id])}
							/>
						</span>
					) : null
				}
				selection={{
					isSelectable: isSavedEvaluator,
					unselectableReason: "Built-in evaluators can not be deleted",
					actions: (selected, clear) => (
						<ConfirmButton
							variant="quiet"
							tone="danger"
							labelIcon={TrashIcon}
							label={`Delete ${formatInt(selected.length)}`}
							confirmLabel={`Delete ${formatInt(selected.length)} for good`}
							onConfirm={async () => {
								await remove(
									selected.map((evaluator) => evaluator.evaluator_id),
								);
								clear();
							}}
						/>
					),
				}}
			/>
		</div>
	);
}
