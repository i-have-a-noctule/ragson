import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { formatDate, formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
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
	PlusIcon,
	ScrollTextIcon,
	TagIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { useDeletePrompts } from "../api/prompt-mutations";
import { usePrompts } from "../api/prompt-queries";
import { isSavedPrompt } from "../model/prompt-form";
import type { PromptEntry } from "../model/prompt-types";

const SOURCE_LABELS: Record<PromptEntry["source"], string> = {
	built_in: "Built in",
	saved: "Saved",
};
const NO_APPROACH = "No approach: the answer prompt as it always was";

const PROMPT_COLUMNS: DataTableColumn<PromptEntry>[] = [
	{
		id: "name",
		header: "Name",
		icon: TagIcon,
		fill: true,
		sortValue: (prompt) => prompt.name,
		cell: (prompt) => (
			<>
				<span className="data-table-name" title={prompt.name}>
					<DataTableRowLink
						to="/prompts/$promptId"
						params={{ promptId: prompt.prompt_id }}
					>
						{prompt.name}
					</DataTableRowLink>
				</span>
				<p className="data-table-meta" title={prompt.text || NO_APPROACH}>
					{prompt.text || NO_APPROACH}
				</p>
			</>
		),
	},
	{
		id: "source",
		header: "Source",
		icon: DocumentIcon,
		sortValue: (prompt) => SOURCE_LABELS[prompt.source],
		cell: (prompt) => SOURCE_LABELS[prompt.source],
	},
	{
		id: "updated",
		header: "Updated",
		icon: CalendarIcon,
		align: "end",
		firstDirection: "descending",
		sortValue: (prompt) => prompt.updated_at ?? "",
		cell: (prompt) =>
			prompt.updated_at ? (
				<span className="mc-mono" title={formatDateTime(prompt.updated_at)}>
					{formatDate(prompt.updated_at)}
				</span>
			) : null,
	},
];

/** Level 1: the answer approaches, built in and saved, with the action that adds one. */
export function PromptsPage() {
	const navigate = useNavigate();
	const prompts = usePrompts();
	const deletePrompts = useDeletePrompts();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const entries = prompts.data?.prompts;
	const savedCount = entries?.filter(isSavedPrompt).length ?? 0;

	const remove = async (promptIds: string[]) => {
		setFailureMessage(null);
		try {
			const result = await deletePrompts.mutateAsync(promptIds);
			setFailureMessage(
				batchFailureMessage(
					result,
					(promptId) =>
						entries?.find((prompt) => prompt.prompt_id === promptId)?.name ??
						promptId,
				),
			);
		} catch (error) {
			setFailureMessage(messageOf(error, "The prompts could not be deleted."));
		}
	};

	return (
		<div className="workspace-section">
			<PageHeader
				icon={ScrollTextIcon}
				title="Prompts"
				titleId="prompts-title"
				description="How the answer model is told to work toward its answer. The answer rules stay the same for every approach."
				actions={
					<Button asChild variant="primary">
						<Link to="/prompts/new">
							<PlusIcon size={14} aria-hidden="true" />
							New prompt
						</Link>
					</Button>
				}
			/>
			{entries && (
				<StatTiles label="Prompt totals">
					<StatTile
						icon={ScrollTextIcon}
						label="Approaches"
						value={formatInt(entries.length)}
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
				label="Prompts"
				columns={PROMPT_COLUMNS}
				rows={entries}
				rowKey={(prompt) => prompt.prompt_id}
				rowLabel={(prompt) => prompt.name}
				status={prompts.status}
				errorMessage={
					prompts.isError
						? messageOf(prompts.error, "Could not load the prompts.")
						: undefined
				}
				onRetry={() => void prompts.refetch()}
				empty={
					<EmptyState icon={ScrollTextIcon} title="No prompts">
						The built-in approaches show here once the server answers.
					</EmptyState>
				}
				summary={entries ? `${formatInt(entries.length)} approaches` : null}
				rowActions={(prompt) =>
					isSavedPrompt(prompt) ? (
						<span className="data-table-row-actions">
							<IconButton
								icon={PencilIcon}
								label={`Edit ${prompt.name}`}
								onClick={() =>
									void navigate({
										to: "/prompts/$promptId/edit",
										params: { promptId: prompt.prompt_id },
									})
								}
							/>
							<ConfirmButton
								icon={TrashIcon}
								variant="text"
								tone="danger"
								label={`Delete ${prompt.name}`}
								confirmLabel="Delete for good"
								confirmNote="Experiments that ran with it keep their copy."
								onConfirm={() => remove([prompt.prompt_id])}
							/>
						</span>
					) : null
				}
				selection={{
					isSelectable: isSavedPrompt,
					unselectableReason: "Built-in approaches can not be deleted",
					actions: (selected, clear) => (
						<ConfirmButton
							variant="quiet"
							tone="danger"
							labelIcon={TrashIcon}
							label={`Delete ${formatInt(selected.length)}`}
							confirmLabel={`Delete ${formatInt(selected.length)} for good`}
							onConfirm={async () => {
								await remove(selected.map((prompt) => prompt.prompt_id));
								clear();
							}}
						/>
					),
				}}
			/>
		</div>
	);
}
