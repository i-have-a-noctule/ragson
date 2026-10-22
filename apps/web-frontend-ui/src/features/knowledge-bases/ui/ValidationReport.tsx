import { formatInt } from "@/shared/lib/format";
import { StatusPill } from "@/shared/ui/StatusPill";
import type {
	KnowledgeBaseDraft,
	ValidationFinding,
} from "../model/knowledge-base-draft-types";
import { VISIBLE_TABLE_ROWS } from "../model/review-tables";

const OKFLINT_VALIDATOR = "okflint";

const countLabel = (count: number, noun: string) =>
	`${formatInt(count)} ${noun}${count === 1 ? "" : "s"}`;

function FindingTable({
	findings,
}: {
	findings: readonly ValidationFinding[];
}) {
	return (
		<div className="table-scroll table-scroll-capped scroll-visible">
			<table className="scoreboard validation-table">
				<caption className="sr-only">Validation errors and warnings</caption>
				<thead>
					<tr>
						<th scope="col">Severity</th>
						<th scope="col">Code</th>
						<th scope="col">File</th>
						<th scope="col">Message</th>
						<th scope="col">Validator</th>
					</tr>
				</thead>
				<tbody>
					{findings.map((finding) => (
						<tr
							key={`${finding.validator}:${finding.code}:${finding.path ?? ""}:${finding.message}`}
						>
							<td>
								{finding.severity === "error" ? (
									<StatusPill status="failed" label="Error" />
								) : (
									<StatusPill status="pending" label="Warning" />
								)}
							</td>
							<td className="validation-code">{finding.code}</td>
							<td className="validation-path">
								{finding.path ?? <span className="hint">Bundle</span>}
							</td>
							<td>{finding.message}</td>
							<td className="validation-code">{finding.validator}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

type ValidationReportProps = Pick<
	KnowledgeBaseDraft,
	"findings" | "validators_run"
>;

export function ValidationReport({
	findings,
	validators_run: validatorsRun,
}: ValidationReportProps) {
	const errors = findings.filter((finding) => finding.severity === "error");
	const warnings = findings.filter((finding) => finding.severity === "warning");
	const rows = [...errors, ...warnings];
	const hasOkflint = validatorsRun.includes(OKFLINT_VALIDATOR);
	return (
		<section className="block" aria-labelledby="draft-validation-title">
			<div className="block-head">
				<h2 className="panel-title" id="draft-validation-title">
					Validation
				</h2>
				<p className="hint">
					Checked with{" "}
					{validatorsRun.length ? validatorsRun.join(" and ") : "no validator"}.
					{!hasOkflint &&
						" okflint is not installed on the server, so its conventions were not checked."}
				</p>
			</div>
			{rows.length === 0 ? (
				<p className="form-note">No errors or warnings.</p>
			) : (
				<>
					<p className="table-summary">
						<span>
							{countLabel(errors.length, "error")},{" "}
							{countLabel(warnings.length, "warning")}
						</span>
						{rows.length > VISIBLE_TABLE_ROWS && (
							<span className="hint">Scroll the table to see all of them.</span>
						)}
					</p>
					<FindingTable findings={rows} />
				</>
			)}
		</section>
	);
}
