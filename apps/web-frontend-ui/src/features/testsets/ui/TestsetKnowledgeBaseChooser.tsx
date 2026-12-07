import { Check } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { useAssignTestsetKnowledgeBases } from "../api/testset-mutations";
import { primaryKnowledgeBaseId } from "../model/testset-knowledge-bases";
import type { TestsetSummary } from "../model/testset-types";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";

interface TestsetKnowledgeBaseChooserProps {
	testset: TestsetSummary;
	onCancel: () => void;
	onSaved: () => void;
}

/** The drawer behind a testset row's picker, like a role's model on Models. */
export function TestsetKnowledgeBaseChooser({
	testset,
	onCancel,
	onSaved,
}: TestsetKnowledgeBaseChooserProps) {
	const assignKnowledgeBases = useAssignTestsetKnowledgeBases();
	const current = primaryKnowledgeBaseId(testset.knowledge_base_ids);
	const [chosen, setChosen] = useState<string | null>(current);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const linkedCount = testset.knowledge_base_ids.length;
	const isUnchanged = chosen === current && linkedCount <= 1;

	const save = async () => {
		if (chosen === null) return;
		setFailureMessage(null);
		try {
			await assignKnowledgeBases.mutateAsync({
				testsetId: testset.testset_id,
				knowledgeBaseIds: [chosen],
			});
			onSaved();
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The knowledge base could not be changed."),
			);
		}
	};

	return (
		<div className="store-chooser" aria-busy={assignKnowledgeBases.isPending}>
			<p className="panel-intro">
				Pick the knowledge base these questions are about. Experiments need it
				to have an index.
			</p>
			{linkedCount > 1 && (
				<p className="hint">
					This testset is linked to {linkedCount} knowledge bases. Saving keeps
					only the one you choose.
				</p>
			)}
			<KnowledgeBaseSelect
				id="testset-knowledge-base-choice"
				value={chosen}
				disabled={assignKnowledgeBases.isPending}
				onChange={setChosen}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="drawer-actions">
				<Button type="button" variant="quiet" onClick={onCancel}>
					Cancel
				</Button>
				<Button
					type="button"
					variant="primary"
					disabled={
						chosen === null || isUnchanged || assignKnowledgeBases.isPending
					}
					aria-busy={assignKnowledgeBases.isPending || undefined}
					onClick={() => void save()}
				>
					<Check size={14} aria-hidden="true" />
					Save
				</Button>
			</div>
		</div>
	);
}
