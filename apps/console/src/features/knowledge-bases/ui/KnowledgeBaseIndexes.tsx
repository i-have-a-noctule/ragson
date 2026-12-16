import { useState } from "react";
import { STORAGE_LOGOS } from "@/features/infrastructure";
import { ModelName } from "@/features/providers";
import { formatInt } from "@/shared/lib/format";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { DataTable, type DataTableColumn } from "@/shared/ui/DataTable";
import {
	ActivityIcon,
	CheckIcon,
	CpuIcon,
	DatabaseIcon,
	LayoutGridIcon,
	NetworkIcon,
	ServerIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { StatusPill } from "@/shared/ui/StatusPill";
import { DEFAULT_INDEX_ID, describeIndex } from "../model/chunkers";
import {
	canMakeDefault,
	indexRowKey,
	isCurrentDefault,
} from "../model/index-catalog";
import {
	describeFootprint,
	VECTOR_FORMAT_LABELS,
} from "../model/index-options";
import type { IndexInfo } from "../model/knowledge-base-types";
import { EntityGraphStatusCell } from "./EntityGraphStatus";
import { IndexBuildProgress } from "./IndexBuildProgress";
import { IndexName } from "./IndexName";

export function IndexStatusPill({ index }: { index: IndexInfo }) {
	switch (index.status) {
		case "building":
			return <StatusPill status="running" label="Building" />;
		case "failed":
			return <StatusPill status="failed" />;
		default:
			return <StatusPill status="done" label="Ready" showsMarker={false} />;
	}
}

export function MakeDefaultButton({
	index,
	onMakeDefault,
}: {
	index: IndexInfo;
	onMakeDefault: (index: IndexInfo) => Promise<void>;
}) {
	const [isWorking, setIsWorking] = useState(false);
	const makeDefault = async () => {
		setIsWorking(true);
		try {
			await onMakeDefault(index);
		} finally {
			setIsWorking(false);
		}
	};
	return (
		<Button
			type="button"
			variant="text"
			disabled={index.status !== "ready" || isWorking}
			aria-busy={isWorking || undefined}
			onClick={() => void makeDefault()}
		>
			<CheckIcon size={14} aria-hidden="true" />
			{isWorking ? "Making default" : "Make default"}
		</Button>
	);
}

interface KnowledgeBaseIndexesProps {
	knowledgeBaseId: string;
	indexes: IndexInfo[];
	onDelete: (indexes: IndexInfo[]) => Promise<void>;
	onMakeDefault: (index: IndexInfo) => Promise<void>;
}

/** The default index stays, and a building index cannot be deleted until it finishes. */
const isDeletable = (index: IndexInfo) =>
	!index.is_default &&
	index.index_id !== DEFAULT_INDEX_ID &&
	index.status !== "building";

function undeletableReasonOf(index: IndexInfo): string | undefined {
	if (index.is_default) return "Make another index the default to remove it.";
	if (index.index_id === DEFAULT_INDEX_ID)
		return "A default index cannot be deleted; rebuild it instead.";
	if (index.status === "building")
		return "An index that is building cannot be deleted.";
	return undefined;
}

export function KnowledgeBaseIndexes({
	knowledgeBaseId,
	indexes,
	onDelete,
	onMakeDefault,
}: KnowledgeBaseIndexesProps) {
	const columns: DataTableColumn<IndexInfo>[] = [
		{
			id: "index",
			header: "Index",
			icon: DatabaseIcon,
			sortValue: (index) => index.index_id,
			cell: (index) => (
				<>
					<span className="data-table-name">
						<IndexName
							indexId={index.index_id}
							chunking={index.chunking}
							options={index.options}
						/>
						{isCurrentDefault(index) && (
							<span className="index-chip">default</span>
						)}
					</span>
					<p className="data-table-meta">{describeIndex(index)}</p>
					{index.error && <p className="row-error">{index.error}</p>}
				</>
			),
		},
		{
			id: "status",
			header: "Status",
			icon: ActivityIcon,
			sortValue: (index) => index.status,
			// The progress cell keeps a wide minimum, so only a running build takes it.
			cell: (index) =>
				index.status === "building" ? (
					<span className="data-table-progress">
						<IndexStatusPill index={index} />
						<IndexBuildProgress progress={index.progress} />
					</span>
				) : (
					<IndexStatusPill index={index} />
				),
		},
		{
			id: "entity-graph",
			header: "Entity graph",
			icon: NetworkIcon,
			sortValue: (index) => index.entity_graph?.status ?? null,
			cell: (index) => <EntityGraphStatusCell index={index} />,
		},
		{
			id: "embedding",
			header: "Embedding",
			icon: CpuIcon,
			sortValue: (index) => index.embedding_model ?? null,
			cell: (index) => (
				<span className="data-table-name">
					<code className="index-embedding">
						{index.embedding_model ? (
							<ModelName model={index.embedding_model} />
						) : (
							"Server default"
						)}
					</code>
					{index.embedding_dimensions && (
						<span className="data-table-meta mc-mono">
							{formatInt(index.embedding_dimensions)} ×{" "}
							{VECTOR_FORMAT_LABELS[index.options.quantization]}
						</span>
					)}
					{index.uses_current_embedding_model && (
						<span className="index-chip">current model</span>
					)}
				</span>
			),
		},
		{
			id: "vector-store",
			header: "Vector store",
			icon: ServerIcon,
			sortValue: (index) => index.vector_store_name,
			cell: (index) => (
				<>
					<span className="logo-option">
						<BrandLogo logo={STORAGE_LOGOS[index.vector_store_type]} />
						{index.vector_store_name}
					</span>
					{index.vector_footprint && (
						<p
							className="data-table-meta"
							title="An estimate of the vectors alone: the memory a search reads, and the disk of the vectors."
						>
							{describeFootprint(index.vector_footprint)}
						</p>
					)}
				</>
			),
		},
		{
			id: "chunks",
			header: "Chunks",
			icon: LayoutGridIcon,
			align: "end",
			sortValue: (index) => index.chunks,
			cell: (index) => (
				<>
					<span className="data-table-number">{formatInt(index.chunks)}</span>
					{index.average_chunk_characters != null && (
						<p className="data-table-meta">
							{formatInt(Math.round(index.average_chunk_characters))} characters
							each
						</p>
					)}
				</>
			),
		},
	];
	return (
		<DataTable
			label={`Indexes of ${knowledgeBaseId}`}
			columns={columns}
			rows={indexes}
			rowKey={indexRowKey}
			rowLabel={(index) => `${index.index_id} in ${index.vector_store_name}`}
			status="success"
			empty={null}
			rowActions={(index) => (
				<span className="data-table-row-actions">
					{canMakeDefault(index) && (
						<MakeDefaultButton index={index} onMakeDefault={onMakeDefault} />
					)}
					<ConfirmButton
						label={`Delete ${index.index_id}`}
						icon={TrashIcon}
						variant="text"
						tone="danger"
						confirmLabel="Delete for good"
						title={undeletableReasonOf(index)}
						disabled={!isDeletable(index)}
						onConfirm={() => onDelete([index])}
					/>
				</span>
			)}
			selection={{
				isSelectable: isDeletable,
				unselectableReason:
					"The default index and a building index cannot be deleted.",
				actions: (selected, clear) => (
					<ConfirmButton
						variant="quiet"
						tone="danger"
						labelIcon={TrashIcon}
						label={`Delete ${formatInt(selected.length)}`}
						confirmLabel={`Delete ${formatInt(selected.length)} for good`}
						onConfirm={async () => {
							await onDelete(selected);
							clear();
						}}
					/>
				),
			}}
		/>
	);
}
