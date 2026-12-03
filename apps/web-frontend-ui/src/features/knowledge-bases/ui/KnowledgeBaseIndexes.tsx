import {
	Activity,
	Cpu,
	Database,
	LayoutGrid,
	Ruler,
	Trash2,
} from "lucide-react";
import { useState } from "react";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { describeIndex } from "../model/chunkers";
import type { IndexInfo } from "../model/knowledge-base-types";
import { IndexBuildProgress } from "./IndexBuildProgress";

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
			{isWorking ? "Making default" : "Make default"}
		</Button>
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
		<Table>
			<caption className="sr-only">Indexes of {knowledgeBaseId}</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" className="sticky-col" icon={Database}>
						Index
					</TableHead>
					<TableHead scope="col" icon={Cpu}>
						Embedding
					</TableHead>
					<TableHead scope="col" icon={Activity}>
						Status
					</TableHead>
					<TableHead scope="col" icon={LayoutGrid}>
						Chunks
					</TableHead>
					<TableHead scope="col" icon={Ruler}>
						Average chunk
					</TableHead>
					<TableHead scope="col">
						<span className="sr-only">Actions</span>
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{indexes.map((index) => (
					<TableRow key={index.index_id}>
						<TableHead scope="row" className="sticky-col">
							<span className="strategy-cell index-name-cell">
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
						</TableHead>
						<TableCell>
							<code className="index-embedding">
								{index.embedding_model ?? "Server default"}
							</code>
						</TableCell>
						<TableCell>
							<div className="index-status-cell">
								<IndexStatusPill index={index} />
								{index.status === "building" && (
									<IndexBuildProgress progress={index.progress} />
								)}
							</div>
						</TableCell>
						<TableCell>
							<div className="metric">
								<span className="metric-value">{formatInt(index.chunks)}</span>
								<SizeBar
									measurement={index.chunks}
									maximum={largestChunkCount}
								/>
							</div>
						</TableCell>
						<TableCell>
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
						</TableCell>
						<TableCell className="index-actions-cell">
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
										icon={Trash2}
										variant="text"
										tone="danger"
										confirmLabel="Delete for good"
										disabled={index.status === "building"}
										onConfirm={() => onDelete(index)}
									/>
								</div>
							)}
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}
