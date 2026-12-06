import { Link } from "@tanstack/react-router";
import { CircleAlert, LayoutGrid, Plus } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { describeIndex } from "../model/chunkers";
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
	const ordered = [...indexes].sort(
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
				Experiments search the default index of {displayNameOf(knowledgeBase)}.
				The other indexes stay available.
			</p>
			<ul className="store-choices">
				{ordered.map((index) => (
					<li
						key={index.index_id}
						className="store-choice"
						data-active={index.is_default || undefined}
					>
						<span className="store-mark" aria-hidden="true">
							<LayoutGrid size={16} />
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
					<CircleAlert aria-hidden="true" />
					<p>{failureMessage}</p>
				</div>
			)}
			<div className="drawer-actions">
				<Button asChild variant="secondary">
					<Link
						to="/knowledge-bases/new-index"
						search={{ knowledgeBaseId: knowledgeBase.id }}
					>
						<Plus size={14} aria-hidden="true" />
						Build another index
					</Link>
				</Button>
			</div>
		</div>
	);
}
