import { Link, useNavigate } from "@tanstack/react-router";
import { Tabs as TabsPrimitive } from "radix-ui";
import { type ReactNode, useState } from "react";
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
	ScaleIcon,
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
import {
	DEFAULT_PROMPTS_TAB,
	isPromptsTab,
	PROMPTS_TAB_TITLES,
	type PromptsSearch,
	type PromptsTab,
} from "../model/prompts-tabs";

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

interface PromptsPageProps {
	search: PromptsSearch;
	/** The Evaluators tab, passed in by the route because the evaluators feature depends on this one. */
	evaluators: ReactNode;
}

/** Level 1: the answer approaches and the evaluators, each in its own underline tab. */
export function PromptsPage({ search, evaluators }: PromptsPageProps) {
	const navigate = useNavigate();
	const tab = search.tab ?? DEFAULT_PROMPTS_TAB;
	const showTab = (nextTab: PromptsTab) =>
		void navigate({
			to: "/prompts",
			search: nextTab === DEFAULT_PROMPTS_TAB ? {} : { tab: nextTab },
		});

	return (
		<div className="workspace-section">
			<PageHeader
				icon={ScrollTextIcon}
				title="Prompts"
				titleId="prompts-title"
				description="How the answer model works toward its answer, and the evaluators that score every answer of an experiment."
				actions={<NewRecordAction tab={tab} />}
			/>
			<TabsPrimitive.Root
				value={tab}
				onValueChange={(value) => {
					if (isPromptsTab(value)) showTab(value);
				}}
				className="mcp-tabs"
			>
				<TabsPrimitive.List
					className="view-tabs view-tabs-line"
					aria-label="Prompts"
				>
					<TabsPrimitive.Trigger value="approaches" className="view-tab">
						<ScrollTextIcon size={14} aria-hidden="true" />
						{PROMPTS_TAB_TITLES.approaches}
					</TabsPrimitive.Trigger>
					<TabsPrimitive.Trigger value="evaluators" className="view-tab">
						<ScaleIcon size={14} aria-hidden="true" />
						{PROMPTS_TAB_TITLES.evaluators}
					</TabsPrimitive.Trigger>
				</TabsPrimitive.List>
				<TabsPrimitive.Content value="approaches" className="mcp-tab">
					<AnswerApproachesTab />
				</TabsPrimitive.Content>
				<TabsPrimitive.Content value="evaluators" className="mcp-tab">
					{evaluators}
				</TabsPrimitive.Content>
			</TabsPrimitive.Root>
		</div>
	);
}

function NewRecordAction({ tab }: { tab: PromptsTab }) {
	return (
		<Button asChild variant="primary">
			{tab === "evaluators" ? (
				<Link to="/prompts/evaluators/new">
					<PlusIcon size={14} aria-hidden="true" />
					New evaluator
				</Link>
			) : (
				<Link to="/prompts/new">
					<PlusIcon size={14} aria-hidden="true" />
					New prompt
				</Link>
			)}
		</Button>
	);
}

function AnswerApproachesTab() {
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
		<div className="section-stack">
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
