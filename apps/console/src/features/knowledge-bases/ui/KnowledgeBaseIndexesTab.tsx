import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
	failingVectorStoresOf,
	infrastructureConnectionsQueryOptions,
} from "@/features/infrastructure";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ArrowRightIcon, DatabaseIcon, HammerIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { indexLabelText } from "../model/index-label";
import type {
	IndexInfo,
	KnowledgeBaseInfo,
} from "../model/knowledge-base-types";
import { KnowledgeBaseIndexes } from "./KnowledgeBaseIndexes";

type Notice = { message: string; isError: boolean } | null;

interface KnowledgeBaseIndexesTabProps {
	knowledgeBase: KnowledgeBaseInfo;
	indexes: IndexInfo[];
	loadError: string | undefined;
	onDeleteIndexes: (indexes: IndexInfo[]) => Promise<void>;
	onMakeDefaultIndex: (index: IndexInfo) => Promise<void>;
}

function BuildIndexLink({
	knowledgeBaseId,
	label,
}: {
	knowledgeBaseId: string;
	label: string;
}) {
	return (
		<Button asChild variant="secondary">
			<Link
				to="/knowledge-bases/new-index"
				search={{ knowledgeBaseId, from: "details" }}
			>
				<HammerIcon size={14} aria-hidden="true" />
				{label}
			</Link>
		</Button>
	);
}

/** The server skips a failing vector store when it lists indexes, so its indexes would vanish without a word. */
function SkippedVectorStores() {
	const connections = useQuery(infrastructureConnectionsQueryOptions());
	const failing = failingVectorStoresOf(connections.data ?? []);
	return failing.map((connection) => (
		<Alert key={connection.connection_id} tone="notice" announces={false}>
			<span>
				Indexes in <strong>{connection.display_name}</strong> are not listed:{" "}
				{connection.display_name} is failing.
			</span>
			<Button asChild variant="text">
				<Link
					to="/infrastructure/connections/$connectionId"
					params={{ connectionId: connection.connection_id }}
					search={{ kind: "vector_store" }}
				>
					Open {connection.display_name}
					<ArrowRightIcon size={14} aria-hidden="true" />
				</Link>
			</Button>
		</Alert>
	));
}

/** Every index of one knowledge base: compare, promote, delete, or build another one. */
export function KnowledgeBaseIndexesTab({
	knowledgeBase,
	indexes,
	loadError,
	onDeleteIndexes,
	onMakeDefaultIndex,
}: KnowledgeBaseIndexesTabProps) {
	const [notice, setNotice] = useState<Notice>(null);
	const isBuiltIn = knowledgeBase.origin === "built_in";

	const deleteIndexes = async (deleted: IndexInfo[]) => {
		try {
			await onDeleteIndexes(deleted);
			setNotice({
				message:
					deleted.length === 1
						? `Deleted index ${indexLabelText(deleted[0].index_id, deleted[0].chunking, deleted[0].options)}.`
						: `Deleted ${formatInt(deleted.length)} indexes.`,
				isError: false,
			});
		} catch (error) {
			setNotice({
				message: messageOf(error, "The indexes could not be deleted."),
				isError: true,
			});
		}
	};

	const makeDefaultIndex = async (index: IndexInfo) => {
		try {
			await onMakeDefaultIndex(index);
			setNotice({
				message: `${indexLabelText(index.index_id, index.chunking, index.options)} is now the default index. The previous default is kept as its own index.`,
				isError: false,
			});
		} catch (error) {
			setNotice({
				message: messageOf(error, "The index could not be made the default."),
				isError: true,
			});
		}
	};

	if (loadError) return <Alert>{loadError}</Alert>;
	if (indexes.length === 0)
		return (
			<>
				<SkippedVectorStores />
				<EmptyState
					icon={DatabaseIcon}
					title="No index yet"
					action={
						!isBuiltIn && (
							<BuildIndexLink
								knowledgeBaseId={knowledgeBase.id}
								label="Build first index"
							/>
						)
					}
				>
					{isBuiltIn
						? "The backend builds the default index on startup."
						: "An index splits the documents into chunks and embeds them, so experiments can search them."}
				</EmptyState>
			</>
		);
	return (
		<Section
			icon={DatabaseIcon}
			title="Indexes"
			titleId="knowledge-base-indexes-title"
			aside={
				<BuildIndexLink
					knowledgeBaseId={knowledgeBase.id}
					label="Build index"
				/>
			}
		>
			<p className="hint">
				Each index chunks and embeds the same documents in its own way, so
				experiments can compare them.
			</p>
			<SkippedVectorStores />
			<div role="status">
				{notice &&
					(notice.isError ? (
						<Alert announces={false}>{notice.message}</Alert>
					) : (
						<p className="form-note">{notice.message}</p>
					))}
			</div>
			<KnowledgeBaseIndexes
				knowledgeBaseId={knowledgeBase.id}
				indexes={indexes}
				onDelete={deleteIndexes}
				onMakeDefault={makeDefaultIndex}
			/>
		</Section>
	);
}
