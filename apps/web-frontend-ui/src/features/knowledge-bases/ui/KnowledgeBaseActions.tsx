import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { useDeleteKnowledgeBase } from "../api/knowledge-base-draft-mutations";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";

export function KnowledgeBaseActions({
	knowledgeBase,
}: {
	knowledgeBase: KnowledgeBaseInfo;
}) {
	const deleteKnowledgeBase = useDeleteKnowledgeBase();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	if (knowledgeBase.origin !== "uploaded") return null;

	const remove = async () => {
		setFailureMessage(null);
		try {
			await deleteKnowledgeBase.mutateAsync(knowledgeBase.id);
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The knowledge base could not be deleted."),
			);
		}
	};

	return (
		<div className="knowledge-base-actions">
			<Link
				to="/knowledge-bases/new"
				search={{ knowledgeBaseId: knowledgeBase.id }}
				className="btn btn-link"
			>
				Add documents
			</Link>
			<ConfirmButton
				label="Delete"
				confirmLabel="Delete for good"
				confirmNote="Removes its documents, every index, the graph and its dataset links."
				onConfirm={remove}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
		</div>
	);
}
