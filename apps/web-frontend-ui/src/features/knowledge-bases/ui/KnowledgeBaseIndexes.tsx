import { useState } from "react";
import { formatInt } from "@/shared/lib/format";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { StatusPill } from "@/shared/ui/StatusPill";
import { describeIndex } from "../model/chunkers";
import type { IndexInfo } from "../model/knowledge-base-types";

const BAR_DECIMAL_PLACES = 1;
const PERCENT = 100;

function SizeBar({
	measurement,
	maximum,
}: {
	measurement: number | null | undefined;
	maximum: number;
}) {
	if (measurement == null || maximum <= 0) return null;
	return (
		<span className="bar" aria-hidden="true">
			<span
				style={{
					width: `${((measurement / maximum) * PERCENT).toFixed(BAR_DECIMAL_PLACES)}%`,
				}}
			/>
		</span>
	);
}

function IndexStatus({ index }: { index: IndexInfo }) {
	switch (index.status) {
		case "building":
			return <StatusPill status="running" label="Building" />;
		case "failed":
			return <StatusPill status="failed" />;
		default:
			return <StatusPill status="done" label="Ready" showsMarker={false} />;
	}
}

function MakeDefaultButton({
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
		<button
			type="button"
			className="btn btn-quiet"
			disabled={index.status !== "ready" || isWorking}
			aria-busy={isWorking || undefined}
			onClick={() => void makeDefault()}
		>
			{isWorking ? "Making default" : "Make default"}
		</button>
	);
}

interface KnowledgeBaseIndexesProps {
	knowledgeBaseId: string;
	indexes: IndexInfo[];
	onDelete: (index: IndexInfo) => Promise<void>;
	onMakeDefault: (index: IndexInfo) => Promise<void>;
}

export function KnowledgeBaseIndexes({
	knowledgeBaseId,
	indexes,
	onDelete,
	onMakeDefault,
}: KnowledgeBaseIndexesProps) {
	const largestChunkCount = Math.max(
		0,
		...indexes.map((index) => index.chunks),
	);
	const largestAverage = Math.max(
		0,
		...indexes.map((index) => index.average_chunk_characters ?? 0),
	);
	return (
		<div className="table-scroll">
			<table className="scoreboard">
				<caption className="sr-only">Indexes of {knowledgeBaseId}</caption>
				<thead>
					<tr>
						<th scope="col" className="sticky-col">
							Index
						</th>
						<th scope="col">Embedding</th>
						<th scope="col">Status</th>
						<th scope="col">Chunks</th>
						<th scope="col">Average chunk</th>
						<th scope="col">
							<span className="sr-only">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{indexes.map((index) => (
						<tr key={index.index_id}>
							<th scope="row" className="sticky-col">
								<span className="strategy-cell">
									<span>
										{index.index_id}
										{index.is_default && (
											<>
												{" "}
												<span className="index-chip">default</span>
											</>
										)}
									</span>
									<span className="strategy-id">{describeIndex(index)}</span>
									{index.error && <p className="row-error">{index.error}</p>}
								</span>
							</th>
							<td>
								<code className="index-embedding">
									{index.embedding_model ?? "Server default"}
								</code>
							</td>
							<td>
								<IndexStatus index={index} />
							</td>
							<td>
								<div className="metric">
									<span className="metric-value">
										{formatInt(index.chunks)}
									</span>
									<SizeBar
										measurement={index.chunks}
										maximum={largestChunkCount}
									/>
								</div>
							</td>
							<td>
								<div className="metric">
									<span className="metric-value">
										{index.average_chunk_characters == null
											? "n/a"
											: `${formatInt(Math.round(index.average_chunk_characters))} characters`}
									</span>
									<SizeBar
										measurement={index.average_chunk_characters}
										maximum={largestAverage}
									/>
								</div>
							</td>
							<td>
								{index.is_default ? (
									<span className="hint">Replace it with Re-index</span>
								) : (
									<div className="run-actions">
										<MakeDefaultButton
											index={index}
											onMakeDefault={onMakeDefault}
										/>
										<ConfirmButton
											label="Delete"
											confirmLabel="Delete for good"
											disabled={index.status === "building"}
											onConfirm={() => onDelete(index)}
										/>
									</div>
								)}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
