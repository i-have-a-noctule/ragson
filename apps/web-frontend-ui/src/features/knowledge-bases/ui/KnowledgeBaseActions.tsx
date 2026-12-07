import { Trash2 } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";

import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { useDeleteKnowledgeBase } from "../api/knowledge-base-draft-mutations";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";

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
		<div className="knowledge-base-actions">
			<ConfirmButton
				label="Delete"
				icon={Trash2}
				variant="text"
				tone="danger"
				confirmLabel="Delete for good"
				confirmNote="Removes its documents, every index, the graph and its dataset links."
				onConfirm={remove}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
		</div>
	);
}
