import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { AlertIcon, LayoutGridIcon } from "@/shared/ui/icons";
import { describeIndex } from "../model/chunkers";
import { indexRowKey } from "../model/index-catalog";
import { displayNameOf } from "../model/knowledge-base-details";
import type { StagedKnowledgeBase } from "../model/knowledge-base-stages";
import type { IndexInfo } from "../model/knowledge-base-types";
import { IndexStatusPill, MakeDefaultButton } from "./KnowledgeBaseIndexes";

interface DefaultIndexChooserProps {
	staged: StagedKnowledgeBase;
	onMakeDefault: (index: IndexInfo) => Promise<void>;
}

// The default index first, then the others; like the store chooser on Storage.
export function DefaultIndexChooser({
	staged,
	onMakeDefault,
}: DefaultIndexChooserProps) {
	const { knowledgeBase, indexes } = staged;
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const ordered = indexes
		.filter(
			(index) =>
				index.uses_current_embedding_model && index.in_default_vector_store,
		)
		.sort(
			(first, second) => Number(second.is_default) - Number(first.is_default),
		);

	const makeDefault = async (index: IndexInfo) => {
		setFailureMessage(null);
		try {
			await onMakeDefault(index);
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The index could not be made the default."),
			);
		}
	};

	return (
		<div className="store-chooser">
			<p className="panel-intro">
				A new experiment contender starts with the default index of{" "}
				{displayNameOf(knowledgeBase)}. Each contender can pick another index.
			</p>
			<ul className="store-choices">
				{ordered.map((index) => (
					<li
						key={indexRowKey(index)}
						className="store-choice"
						data-active={index.is_default || undefined}
					>
						<span className="store-mark" aria-hidden="true">
							<LayoutGridIcon size={16} />
						</span>
						<div className="store-row-text">
							<span className="store-row-name">
								<span className="mc-name mc-mono">{index.index_id}</span>
								<span className="mc-sub">{formatInt(index.chunks)} chunks</span>
							</span>
							<code className="store-row-address">
								{describeIndex(index)} ·{" "}
								{index.embedding_model ?? "Server default"}
							</code>
						</div>
						<IndexStatusPill index={index} />
						<div className="store-row-actions">
							{index.is_default ? (
								<span className="tag tag-active">Default</span>
							) : (
								<MakeDefaultButton index={index} onMakeDefault={makeDefault} />
							)}
						</div>
					</li>
				))}
			</ul>
			{failureMessage && (
				<div className="row-problem" role="alert">
					<AlertIcon aria-hidden="true" />
					<p>{failureMessage}</p>
				</div>
			)}
		</div>
	);
}
