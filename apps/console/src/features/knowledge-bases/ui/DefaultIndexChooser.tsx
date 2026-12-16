import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { AlertIcon, LayoutGridIcon, PlusIcon } from "@/shared/ui/icons";
import { describeIndex } from "../model/chunkers";
import { defaultIndexChoices, indexRowKey } from "../model/index-catalog";
import { displayNameOf } from "../model/knowledge-base-details";
import type { StagedKnowledgeBase } from "../model/knowledge-base-stages";
import type { IndexInfo } from "../model/knowledge-base-types";
import { IndexFacts } from "./IndexFacts";
import { IndexName } from "./IndexName";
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
	const ordered = defaultIndexChoices(indexes);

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

	if (ordered.length === 0)
		return (
			<EmptyState
				icon={LayoutGridIcon}
				title="No ready index"
				action={
					<Button asChild variant="secondary">
						<Link
							to="/knowledge-bases/new-index"
							search={{ knowledgeBaseId: knowledgeBase.id }}
						>
							<PlusIcon size={14} aria-hidden="true" />
							Build index
						</Link>
					</Button>
				}
			>
				{displayNameOf(knowledgeBase)} has no index ready to search. Build one,
				and it becomes the default index.
			</EmptyState>
		);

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
								<IndexName
									indexId={index.index_id}
									chunking={index.chunking}
									options={index.options}
									className="mc-name"
								/>
								<span className="mc-sub">{formatInt(index.chunks)} chunks</span>
							</span>
							<IndexFacts
								embeddingModel={index.embedding_model}
								embeddingProviderType={index.embedding_provider_type}
								vectorStoreName={index.vector_store_name}
								vectorStoreType={index.vector_store_type}
								embeddingDimensions={index.embedding_dimensions}
								quantization={index.options.quantization}
								extra={describeIndex(index)}
							/>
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
