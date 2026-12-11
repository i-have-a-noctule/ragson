import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { TrashIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { useDeleteKnowledgeBase } from "../api/knowledge-base-draft-mutations";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";

/** The last section of the Details tab. A built-in knowledge base cannot be deleted, so it has none. */
export function KnowledgeBaseActions({
	knowledgeBase,
	onDeleted,
}: {
	knowledgeBase: KnowledgeBaseInfo;
	onDeleted: () => void;
}) {
	const deleteKnowledgeBase = useDeleteKnowledgeBase();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	if (knowledgeBase.origin === "built_in") return null;

	const remove = async () => {
		setFailureMessage(null);
		try {
			await deleteKnowledgeBase.mutateAsync(knowledgeBase.id);
			onDeleted();
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The knowledge base could not be deleted."),
			);
		}
	};

	return (
		<Section
			icon={TrashIcon}
			title="Delete knowledge base"
			titleId="knowledge-base-delete-title"
		>
			<p className="hint">
				Removes its documents, every index, the graph and its test set links.
			</p>
			<span className="knowledge-base-actions">
				<ConfirmButton
					label="Delete knowledge base"
					labelIcon={TrashIcon}
					variant="quiet"
					tone="danger"
					confirmLabel="Delete for good"
					onConfirm={remove}
				/>
			</span>
			{failureMessage && <Alert>{failureMessage}</Alert>}
		</Section>
	);
}
