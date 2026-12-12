import { formatDateTime, formatInt } from "@/shared/lib/format";
import { describeChunking } from "./chunkers";
import type { IngestionReport } from "./knowledge-base-types";

export interface IngestionFact {
	label: string;
	value: string;
}

export function describeIngestionReport(
	report: IngestionReport,
): IngestionFact[] {
	return [
		{ label: "Concepts", value: formatInt(report.concepts) },
		{ label: "Chunks", value: formatInt(report.chunks_total) },
		{
			label: "Average chunk",
			value: `${formatInt(Math.round(report.average_chunk_characters))} characters`,
		},
		{ label: "Graph edges", value: formatInt(report.edges_created) },
		{ label: "Embedding model", value: report.embedding_model },
		{ label: "Chunking", value: describeChunking(report.chunking) },
		{ label: "Ingested", value: formatDateTime(report.ingested_at) },
	];
}
