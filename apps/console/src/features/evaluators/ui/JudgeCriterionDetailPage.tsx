import { Link } from "@tanstack/react-router";
import { formatDateTime } from "@/shared/lib/format";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import {
	CheckIcon,
	HistoryIcon,
	PencilIcon,
	ScaleIcon,
	ScrollTextIcon,
	XIcon,
} from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Section } from "@/shared/ui/Section";
import type { JudgePromptEntry } from "../model/evaluator-types";
import {
	JUDGE_CRITERION_LABELS,
	JUDGE_CRITERION_SUMMARIES,
} from "../model/judge-criteria";
import { JudgeCriterionGate } from "./JudgeCriterionGate";

/** Level 2: one judge criterion, its instruction, its criteria and the default it can go back to. */
export function JudgeCriterionDetailPage({ criterion }: { criterion: string }) {
	return (
		<JudgeCriterionGate criterion={criterion}>
			{(entry) => <JudgeCriterionDetails entry={entry} />}
		</JudgeCriterionGate>
	);
}

function JudgeCriterionDetails({ entry }: { entry: JudgePromptEntry }) {
	return (
		<div className="workspace-section">
			<div className="history-detail">
				<BackLink
					to="/evals"
					search={{ metric: entry.criterion }}
					label="Evals"
				/>
				<PageHeader
					icon={ScaleIcon}
					title={JUDGE_CRITERION_LABELS[entry.criterion]}
					titleId="judge-criterion-title"
					description={JUDGE_CRITERION_SUMMARIES[entry.criterion]}
					actions={
						<Button asChild variant="secondary">
							<Link
								to="/evals/judge/$criterion/edit"
								params={{ criterion: entry.criterion }}
								search={{ from: "details" }}
							>
								<PencilIcon size={14} aria-hidden="true" />
								Edit
							</Link>
						</Button>
					}
				/>
				<div className="section-stack">
					<Section
						icon={ScrollTextIcon}
						title="Instruction"
						titleId="judge-instruction-title"
						aside={
							<span className="mc-sub">
								{entry.updated_at
									? `Edited ${formatDateTime(entry.updated_at)}`
									: "Default"}
							</span>
						}
					>
						<p className="hint">
							The judge scores its four metrics in one decision call per answer.
							This score is the probability that the answer passes.
						</p>
						<pre className="prompt-text scroll-visible">
							{entry.instructions}
						</pre>
					</Section>
					<Section
						icon={CheckIcon}
						title="Pass when"
						titleId="judge-pass-title"
					>
						<p className="evaluator-criterion">{entry.pass_criterion}</p>
					</Section>
					<Section icon={XIcon} title="Fail when" titleId="judge-fail-title">
						<p className="evaluator-criterion">{entry.fail_criterion}</p>
					</Section>
					{entry.is_edited && (
						<Section
							icon={HistoryIcon}
							title="Default text"
							titleId="judge-default-title"
						>
							<p className="hint">
								The text that ships with Ragson. Restore it in the editor.
							</p>
							<pre className="prompt-text scroll-visible">
								{`${entry.default.instructions}\n\nPass when: ${entry.default.pass_criterion}\n\nFail when: ${entry.default.fail_criterion}`}
							</pre>
						</Section>
					)}
				</div>
			</div>
		</div>
	);
}
