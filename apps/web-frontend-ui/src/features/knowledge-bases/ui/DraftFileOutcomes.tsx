import { CircleCheck, FileText, HardDrive, StickyNote } from "lucide-react";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type { DraftFileOutcome } from "../model/knowledge-base-draft-types";
import { VISIBLE_TABLE_ROWS } from "../model/review-tables";
import { fileSizeLabel } from "../model/upload-limits";

function OutcomePill({ outcome }: { outcome: DraftFileOutcome }) {
	switch (outcome.status) {
		case "converted":
			return <StatusPill status="done" label="Converted" />;
		case "skipped":
			return <StatusPill status="pending" label="Skipped" />;
		default:
			return <StatusPill status="failed" />;
	}
}

function outcomeNote(outcome: DraftFileOutcome): string | null {
	if (outcome.duplicate_of)
		return `Same content as ${outcome.duplicate_of}, so it is left out.`;
	return (
		outcome.limitation_message ?? outcome.table_note ?? outcome.error ?? null
	);
}

interface DraftFileOutcomesProps {
	files: readonly DraftFileOutcome[];
	isAddingDocuments: boolean;
}

export function DraftFileOutcomes({
	files,
	isAddingDocuments,
}: DraftFileOutcomesProps) {
	if (files.length === 0) return null;
	return (
		<section className="block" aria-labelledby="draft-files-title">
			<h2 className="panel-title" id="draft-files-title">
				<FileText className="title-icon" aria-hidden="true" />
				Documents
			</h2>
			<p className="table-summary">
				<span>
					{files.length === 1 ? "1 document" : `${files.length} documents`}
				</span>
				{files.length > VISIBLE_TABLE_ROWS && (
					<span className="hint">Scroll the table to see all of them.</span>
				)}
			</p>
			<Table containerClassName="table-scroll-capped">
				<caption className="sr-only">
					Conversion result of each document
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" className="sticky-col" icon={FileText}>
							File
						</TableHead>
						<TableHead scope="col" icon={HardDrive}>
							Size
						</TableHead>
						<TableHead scope="col" icon={CircleCheck}>
							Result
						</TableHead>
						<TableHead scope="col" icon={StickyNote}>
							Notes
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{files.map((outcome) => (
						<TableRow key={outcome.file_name}>
							<TableHead scope="row" className="sticky-col">
								<span className="strategy-cell">
									<span>{outcome.file_name}</span>
									{isAddingDocuments && (
										<span className="strategy-id">
											{outcome.is_new ? "new" : "already in the knowledge base"}
										</span>
									)}
								</span>
							</TableHead>
							<TableCell>{fileSizeLabel(outcome.size_bytes)}</TableCell>
							<TableCell>
								<OutcomePill outcome={outcome} />
							</TableCell>
							<TableCell>
								{outcomeNote(outcome) ?? <span className="hint">None</span>}
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</section>
	);
}
