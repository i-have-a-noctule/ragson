import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { DataTable, type DataTableColumn } from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import {
	CheckIcon,
	DocumentIcon,
	EyeIcon,
	PencilIcon,
	PlusIcon,
	ScrollTextIcon,
	TagIcon,
	TrashIcon,
	XIcon,
} from "@/shared/ui/icons";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { useDeletePrompts } from "../api/prompt-mutations";
import { usePrompts } from "../api/prompt-queries";
import { isSavedPrompt } from "../model/prompt-form";
import type { PromptEntry } from "../model/prompt-types";
import { AnswerApproachEditor } from "./AnswerApproachEditor";
import { AnswerApproachPrompts } from "./AnswerApproachPrompts";

const SOURCE_LABELS: Record<PromptEntry["source"], string> = {
	built_in: "Built in",
	saved: "Saved",
};
const NO_APPROACH = "No approach: the answer prompt as it always was";

type DrawerView =
	| { kind: "list" }
	| { kind: "edit"; approach: PromptEntry | null }
	| { kind: "prompt"; approach: PromptEntry };

const LIST_VIEW: DrawerView = { kind: "list" };

const APPROACH_COLUMNS: DataTableColumn<PromptEntry>[] = [
	{
		id: "name",
		header: "Name",
		icon: TagIcon,
		fill: true,
		sortValue: (approach) => approach.name,
		cell: (approach) => (
			<>
				<span className="data-table-name" title={approach.name}>
					{approach.name}
				</span>
				<p className="data-table-meta" title={approach.text || NO_APPROACH}>
					{approach.text || NO_APPROACH}
				</p>
			</>
		),
	},
	{
		id: "source",
		header: "Source",
		icon: DocumentIcon,
		sortValue: (approach) => SOURCE_LABELS[approach.source],
		cell: (approach) => SOURCE_LABELS[approach.source],
	},
];

function titleOf(view: DrawerView): string {
	if (view.kind === "prompt") return `${view.approach.name}: the full prompt`;
	if (view.kind === "list") return "Answer approaches";
	return view.approach ? `Edit ${view.approach.name}` : "New approach";
}

interface AnswerApproachDrawerProps {
	/** The title of the contender that opened it; null is closed. */
	contenderTitle: string | null;
	onUse: (approach: PromptEntry) => void;
	/** A saved approach changed, so a contender that uses it must show its new name. */
	onSaved: (approach: PromptEntry) => void;
	onDeleted: (promptId: string) => void;
	onClose: () => void;
}

/** Level 3: the approaches as views of one drawer (the list, the editor and the full prompt). */
export function AnswerApproachDrawer({
	contenderTitle,
	onUse,
	onSaved,
	onDeleted,
	onClose,
}: AnswerApproachDrawerProps) {
	const [view, setView] = useState<DrawerView>(LIST_VIEW);
	const [isEdited, setIsEdited] = useState(false);
	const [isCloseBlocked, setIsCloseBlocked] = useState(false);
	const showView = (next: DrawerView) => {
		setView(next);
		setIsEdited(false);
		setIsCloseBlocked(false);
	};
	const close = () => {
		showView(LIST_VIEW);
		onClose();
	};
	const use = (approach: PromptEntry) => {
		onUse(approach);
		close();
	};
	return (
		<SideDrawer
			isOpen={contenderTitle !== null}
			isWide
			title={titleOf(view)}
			description={
				view.kind === "list"
					? `How the answer model works toward its answer. Use one for ${contenderTitle}.`
					: undefined
			}
			onClose={() => (isEdited ? setIsCloseBlocked(true) : close())}
		>
			{isCloseBlocked && (
				<Alert tone="notice">
					<span>This approach is not saved. Close and lose your changes?</span>
					<span className="run-actions">
						<Button
							type="button"
							variant="quiet"
							onClick={() => setIsCloseBlocked(false)}
						>
							<PencilIcon size={14} aria-hidden="true" />
							Keep editing
						</Button>
						<Button type="button" variant="quiet" tone="danger" onClick={close}>
							<XIcon size={14} aria-hidden="true" />
							Close without saving
						</Button>
					</span>
				</Alert>
			)}
			{view.kind === "list" && (
				<ApproachList
					onUse={use}
					onEdit={(approach) => showView({ kind: "edit", approach })}
					onShowPrompt={(approach) => showView({ kind: "prompt", approach })}
					onDeleted={onDeleted}
				/>
			)}
			{view.kind === "edit" && (
				<AnswerApproachEditor
					approach={view.approach}
					onEditedChange={setIsEdited}
					onCancel={() => showView(LIST_VIEW)}
					onSaved={(approach) => {
						onSaved(approach);
						showView(LIST_VIEW);
					}}
				/>
			)}
			{view.kind === "prompt" && (
				<AnswerApproachPrompts
					approach={view.approach}
					onUse={() => use(view.approach)}
					onCancel={() => showView(LIST_VIEW)}
				/>
			)}
		</SideDrawer>
	);
}

function ApproachList({
	onUse,
	onEdit,
	onShowPrompt,
	onDeleted,
}: {
	onUse: (approach: PromptEntry) => void;
	onEdit: (approach: PromptEntry | null) => void;
	onShowPrompt: (approach: PromptEntry) => void;
	onDeleted: (promptId: string) => void;
}) {
	const prompts = usePrompts();
	const deletePrompts = useDeletePrompts();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const approaches = prompts.data?.prompts;

	const remove = async (approach: PromptEntry) => {
		setFailureMessage(null);
		try {
			const result = await deletePrompts.mutateAsync([approach.prompt_id]);
			const failure = batchFailureMessage(result, () => approach.name);
			if (failure) setFailureMessage(failure);
			else onDeleted(approach.prompt_id);
		} catch (error) {
			setFailureMessage(messageOf(error, "The approach could not be deleted."));
		}
	};

	return (
		<>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<DataTable
				label="Answer approaches"
				columns={APPROACH_COLUMNS}
				rows={approaches}
				rowKey={(approach) => approach.prompt_id}
				rowLabel={(approach) => approach.name}
				status={prompts.status}
				errorMessage={
					prompts.isError
						? messageOf(prompts.error, "Could not load the approaches.")
						: undefined
				}
				onRetry={() => void prompts.refetch()}
				empty={
					<EmptyState icon={ScrollTextIcon} title="No approaches">
						The built-in approaches show here once the server answers.
					</EmptyState>
				}
				summary={approaches ? `${approaches.length} approaches` : null}
				rowActions={(approach) => (
					<span className="data-table-row-actions">
						<Button
							type="button"
							variant="text"
							aria-label={`Use ${approach.name}`}
							onClick={() => onUse(approach)}
						>
							<CheckIcon size={14} aria-hidden="true" />
							Use
						</Button>
						<IconButton
							icon={EyeIcon}
							label={`Show the full prompt of ${approach.name}`}
							onClick={() => onShowPrompt(approach)}
						/>
						{isSavedPrompt(approach) && (
							<>
								<IconButton
									icon={PencilIcon}
									label={`Edit ${approach.name}`}
									onClick={() => onEdit(approach)}
								/>
								<ConfirmButton
									icon={TrashIcon}
									variant="text"
									tone="danger"
									label={`Delete ${approach.name}`}
									confirmLabel="Delete for good"
									confirmNote="Experiments that ran with it keep their copy."
									onConfirm={() => remove(approach)}
								/>
							</>
						)}
					</span>
				)}
			/>
			<div className="drawer-actions">
				<Button type="button" variant="secondary" onClick={() => onEdit(null)}>
					<PlusIcon size={14} aria-hidden="true" />
					New approach
				</Button>
			</div>
		</>
	);
}
