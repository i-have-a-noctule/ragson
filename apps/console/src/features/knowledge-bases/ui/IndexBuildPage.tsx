import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { useViewStart } from "@/shared/hooks/useViewStart";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { HammerIcon, LayersIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Section } from "@/shared/ui/Section";
import {
	indexesQueryOptions,
	useKnowledgeBases,
} from "../api/knowledge-base-queries";
import { DEFAULT_EMBEDDING } from "../model/default-embedding";
import { isCurrentDefault } from "../model/index-catalog";
import type { IndexBuildSearch } from "../model/knowledge-base-detail-tabs";
import { displayNameOf } from "../model/knowledge-base-details";
import { IndexBuildForm, type IndexBuildStart } from "./IndexBuildForm";
import { IndexBuildStatus } from "./IndexBuildStatus";

interface IndexBuildPageProps {
	knowledgeBaseId: string;
	from: IndexBuildSearch["from"];
}

export function IndexBuildPage({ knowledgeBaseId, from }: IndexBuildPageProps) {
	const knowledgeBases = useKnowledgeBases();
	const embedding = DEFAULT_EMBEDDING;
	const indexes = useQuery(indexesQueryOptions(knowledgeBaseId, embedding));
	const [started, setStarted] = useState<IndexBuildStart | null>(null);
	useViewStart(started ? "progress" : "form");
	const knowledgeBase = knowledgeBases.data?.find(
		(each) => each.id === knowledgeBaseId,
	);
	const name = knowledgeBase ? displayNameOf(knowledgeBase) : knowledgeBaseId;
	const failedQuery = knowledgeBases.isError
		? knowledgeBases
		: indexes.isError
			? indexes
			: null;

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="index-build-page-title">
				{from !== undefined ? (
					<BackLink
						to="/knowledge-bases/$knowledgeBaseId"
						params={{ knowledgeBaseId }}
						search={{ tab: "indexes" }}
						label={name}
					/>
				) : (
					<BackLink to="/knowledge-bases" label="Knowledge bases" />
				)}
				<PageHeader
					icon={LayersIcon}
					title={`New index for ${name}`}
					titleId="index-build-page-title"
					description="Choose how to split the documents and which model embeds them. Experiments can then compare this index with the others."
				/>
			</section>

			{failedQuery && (
				<Alert>
					{messageOf(failedQuery.error, "Could not load the knowledge base.")}
					<Button
						type="button"
						variant="quiet"
						onClick={() => void failedQuery.refetch()}
					>
						Try again
					</Button>
				</Alert>
			)}
			{!failedQuery && (knowledgeBases.isPending || indexes.isPending) && (
				<Loader size="page" motion="fill" label="Loading the knowledge base" />
			)}
			{knowledgeBases.isSuccess && !knowledgeBase && (
				<EmptyState
					icon={LayersIcon}
					title="Knowledge base not found"
					action={
						<Button asChild variant="secondary">
							<Link to="/knowledge-bases">Go to knowledge bases</Link>
						</Button>
					}
				>
					No knowledge base has the id {knowledgeBaseId}. It may have been
					deleted.
				</EmptyState>
			)}
			{knowledgeBase && indexes.isSuccess && !started && (
				<IndexBuildForm
					knowledgeBase={knowledgeBase}
					defaultIndex={indexes.data.find(isCurrentDefault)}
					onStarted={setStarted}
				/>
			)}
			{knowledgeBase && started && (
				<Section icon={HammerIcon} title="Building the index">
					<IndexBuildStatus
						knowledgeBaseId={knowledgeBase.id}
						indexId={started.indexId}
						embedding={started.embedding}
						vectorStoreConnectionId={started.vectorStoreConnectionId}
					/>
				</Section>
			)}
		</div>
	);
}
