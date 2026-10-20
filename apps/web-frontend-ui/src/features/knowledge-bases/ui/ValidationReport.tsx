import type {
	KnowledgeBaseDraft,
	ValidationFinding,
} from "../model/knowledge-base-draft-types";

const OKFLINT_VALIDATOR = "okflint";

function FindingList({ findings }: { findings: readonly ValidationFinding[] }) {
	return (
		<ul className="validation-findings">
			{findings.map((finding) => (
				<li
					key={`${finding.validator}:${finding.code}:${finding.path ?? ""}:${finding.message}`}
					className="validation-finding"
					data-severity={finding.severity}
				>
					<span className="validation-finding-meta">
						<span>{finding.code}</span>
						{finding.path && <span>{finding.path}</span>}
						<span>{finding.validator}</span>
					</span>
					<span>{finding.message}</span>
				</li>
			))}
		</ul>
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
			{errors.length === 0 && warnings.length === 0 && (
				<p className="form-note">No errors or warnings.</p>
			)}
			{errors.length > 0 && (
				<>
					<h3 className="field-label">
						{errors.length === 1 ? "1 error" : `${errors.length} errors`}
					</h3>
					<FindingList findings={errors} />
				</>
			)}
			{warnings.length > 0 && (
				<>
					<h3 className="field-label">
						{warnings.length === 1
							? "1 warning"
							: `${warnings.length} warnings`}
					</h3>
					<FindingList findings={warnings} />
				</>
			)}
		</section>
	);
}
