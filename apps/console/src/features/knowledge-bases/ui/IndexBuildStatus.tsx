import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ProviderSelection } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { FlaskIcon } from "@/shared/ui/icons";
import { StatusPill } from "@/shared/ui/StatusPill";
import { indexesQueryOptions } from "../api/knowledge-base-queries";
import type { TabularStrategy } from "../model/knowledge-base-draft-types";
import { TABULAR_STRATEGY_COPY } from "../model/tabular-strategy";
import { IndexBuildProgress } from "./IndexBuildProgress";
import { IndexName } from "./IndexName";

interface IndexBuildStatusProps {
	knowledgeBaseId: string;
	indexId: string;
	embedding: ProviderSelection | null;
	/** The store the build writes to, when the caller chose one: the same index id can live in another store. */
	vectorStoreConnectionId?: string;
	/** How its tables were handled, when the caller knows. */
	tableHandling?: TabularStrategy | null;
}

export function IndexBuildStatus({
	knowledgeBaseId,
	indexId,
	embedding,
	vectorStoreConnectionId,
	tableHandling = null,
}: IndexBuildStatusProps) {
	const tablesNote = tableHandling
		? TABULAR_STRATEGY_COPY[tableHandling].readyNote
		: null;
	const indexes = useQuery(indexesQueryOptions(knowledgeBaseId, embedding));
	const index = indexes.data?.find(
		(each) =>
			each.index_id === indexId &&
			(vectorStoreConnectionId === undefined ||
				each.vector_store_connection_id === vectorStoreConnectionId),
	);
	if (indexes.isError)
		return (
			<Alert>
				{messageOf(indexes.error, "Could not load the index status.")}
			</Alert>
		);
	if (!index || index.status === "building")
		return (
			<div className="draft-stages">
				<div className="draft-stage" data-state="running" aria-live="polite">
					<span>Chunking and embedding every document</span>
					<StatusPill status="running" label="Building" />
				</div>
				<IndexBuildProgress progress={index?.progress} />
			</div>
		);
	// A failed rebuild keeps the old index, which stays ready.
	if (index.status === "failed" || index.error)
		return <Alert>{index.error ?? "The index build failed."}</Alert>;
	return (
		<div className="draft-stages" aria-live="polite">
			<div className="draft-stage">
				<span>
					Index <IndexName indexId={indexId} /> of {knowledgeBaseId} is ready
					for questions.
				</span>
				<StatusPill status="done" label="Ready" />
			</div>
			{tablesNote && (
				<Alert tone="notice" announces={false}>
					{tablesNote}
				</Alert>
			)}
			<div className="run-actions">
				<Button asChild variant="quiet">
					<Link to="/knowledge-bases">Go to knowledge bases</Link>
				</Button>
				<Button asChild variant="secondary">
					<Link to="/experiments/new">
						<FlaskIcon size={14} aria-hidden="true" />
						Run an experiment on it
					</Link>
				</Button>
			</div>
		</div>
	);
}
