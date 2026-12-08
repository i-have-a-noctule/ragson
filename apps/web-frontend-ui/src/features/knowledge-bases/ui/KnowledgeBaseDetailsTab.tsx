import { Info, Lock, Tag } from "lucide-react";
import { Section } from "@/shared/ui/Section";
import { handledAs } from "../model/file-routes";
import { canEditDetails } from "../model/knowledge-base-details";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";
import { ORIGIN_LABELS } from "../model/pipeline-stages";
import { KnowledgeBaseActions } from "./KnowledgeBaseActions";
import { KnowledgeBaseDetailsForm } from "./KnowledgeBaseDetailsForm";

/** Name, description and language, the facts that do not change, and Delete. */
export function KnowledgeBaseDetailsTab({
	knowledgeBase,
	onDeleted,
}: {
	knowledgeBase: KnowledgeBaseInfo;
	onDeleted: () => void;
}) {
	return (
		<div className="section-stack">
			<Section icon={Tag} title="Details" titleId="knowledge-base-details-tab">
				{canEditDetails(knowledgeBase) ? (
					<KnowledgeBaseDetailsForm
						key={knowledgeBase.id}
						knowledgeBase={knowledgeBase}
					/>
				) : (
					<p className="hint knowledge-base-built-in-note">
						<Lock size={14} aria-hidden="true" />
						Seed knowledge base. It cannot be edited or deleted.
					</p>
				)}
			</Section>
			<Section icon={Info} title="Facts" titleId="knowledge-base-facts-title">
				<dl className="knowledge-base-facts">
					<dt>Id</dt>
					<dd>
						<code className="knowledge-base-id">{knowledgeBase.id}</code>
					</dd>
					<dt>Source</dt>
					<dd>{ORIGIN_LABELS[knowledgeBase.origin]}</dd>
					{knowledgeBase.composer && (
						<>
							<dt>Documents</dt>
							<dd>{handledAs("documents", knowledgeBase.composer, null)}</dd>
						</>
					)}
					{knowledgeBase.tabular_strategy && (
						<>
							<dt>Tables</dt>
							<dd>
								{handledAs("tables", null, knowledgeBase.tabular_strategy)}
							</dd>
						</>
					)}
				</dl>
			</Section>
			<KnowledgeBaseActions
				knowledgeBase={knowledgeBase}
				onDeleted={onDeleted}
			/>
		</div>
	);
}
