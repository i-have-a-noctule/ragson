import { StatusPill } from "@/shared/ui/StatusPill";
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
	return outcome.limitation_message ?? outcome.error ?? null;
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
			<div className="table-scroll table-scroll-capped scroll-visible">
				<table className="scoreboard">
					<caption className="sr-only">
						Conversion result of each document
					</caption>
					<thead>
						<tr>
							<th scope="col" className="sticky-col">
								File
							</th>
							<th scope="col">Size</th>
							<th scope="col">Result</th>
							<th scope="col">Notes</th>
						</tr>
					</thead>
					<tbody>
						{files.map((outcome) => (
							<tr key={outcome.file_name}>
								<th scope="row" className="sticky-col">
									<span className="strategy-cell">
										<span>{outcome.file_name}</span>
										{isAddingDocuments && (
											<span className="strategy-id">
												{outcome.is_new
													? "new"
													: "already in the knowledge base"}
											</span>
										)}
									</span>
								</th>
								<td>{fileSizeLabel(outcome.size_bytes)}</td>
								<td>
									<OutcomePill outcome={outcome} />
								</td>
								<td>
									{outcomeNote(outcome) ?? <span className="hint">None</span>}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}
