import { useNavigate } from "@tanstack/react-router";
import { Fragment } from "react";
import { categoryLabel } from "@/features/testsets";
import { formatPercent } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	ArrowRightIcon,
	Columns2Icon,
	DocumentIcon,
	ListChecksIcon,
	ListFilterIcon,
	ListTreeIcon,
} from "@/shared/ui/icons";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { evaluatorsOf } from "../model/custom-metrics";
import type {
	ExperimentDetailSearch,
	RunAuditSearch,
} from "../model/experiment-detail-search";
import type { Experiment, ScoringRule } from "../model/experiment-types";
import {
	filterQuestionRows,
	orderQuestionRows,
	QUESTION_FILTERS,
	QUESTION_ORDERS,
	QUESTION_VERDICT_LABELS,
	type QuestionFilter,
	type QuestionOrder,
	type QuestionRow,
	questionRows,
} from "../model/question-inspector";
import { CompareAnswersDrawer } from "./CompareAnswersDrawer";

const DEFAULT_FILTER: QuestionFilter = "all";
const DEFAULT_ORDER: QuestionOrder = "testset";

function Switch<Id extends string>({
	name,
	label,
	options,
	value,
	onChange,
}: {
	name: string;
	label: string;
	options: readonly { id: Id; label: string }[];
	value: Id;
	onChange: (value: Id) => void;
}) {
	return (
		<div
			className="segmented segmented-compact"
			role="radiogroup"
			aria-label={label}
		>
			{options.map((option) => (
				<label key={option.id}>
					<input
						type="radio"
						name={name}
						checked={value === option.id}
						onChange={() => onChange(option.id)}
					/>
					{option.label}
				</label>
			))}
		</div>
	);
}

function countText(count: number, singular: string, plural: string) {
	return `${count} ${count === 1 ? singular : plural}`;
}

interface QuestionsViewProps {
	experiment: Experiment;
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
	filter: QuestionFilter | undefined;
	order: QuestionOrder | undefined;
	comparedQuestionId: string | undefined;
	auditSearch: RunAuditSearch;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
}

/** Every question with the score of each contender; Compare opens its answers one under the other. */
export function QuestionsView({
	experiment,
	rule,
	names,
	filter = DEFAULT_FILTER,
	order = DEFAULT_ORDER,
	comparedQuestionId,
	auditSearch,
	onSearch,
}: QuestionsViewProps) {
	const navigate = useNavigate();
	const { contenders, cases } = experiment;
	const openAudit = (caseId: string) =>
		void navigate({
			to: "/experiments/$experimentId/cases/$caseId",
			params: { experimentId: experiment.experiment_id, caseId },
			search: auditSearch,
		});
	const nameOf = (contenderId: string) => names.get(contenderId) ?? "";
	const baselineId =
		contenders.find(
			(contender) =>
				contender.contender_id === experiment.baseline_contender_id,
		)?.contender_id ??
		contenders[0]?.contender_id ??
		null;
	const allRows = questionRows(experiment, rule);
	if (allRows.length === 0)
		return (
			<EmptyState icon={DocumentIcon} title="No questions">
				This experiment has no questions to compare.
			</EmptyState>
		);
	const rows = orderQuestionRows(
		filterQuestionRows(allRows, filter, baselineId),
		order,
	);
	const disagreeCount = filterQuestionRows(
		allRows,
		"disagree",
		baselineId,
	).length;
	const nobodyRightCount = filterQuestionRows(
		allRows,
		"nobody_right",
		baselineId,
	).length;
	const comparedCase =
		cases.find(
			(caseResult) => caseResult.case.case_id === comparedQuestionId,
		) ?? null;
	const showsCategories = order === "testset";
	const cellText = (row: QuestionRow, contenderId: string) => {
		const score = row.scores[contenderId] ?? null;
		const verdict = row.verdicts[contenderId] ?? "pending";
		if (rule === "judge" && score !== null && verdict !== "failed")
			return formatPercent(score);
		return QUESTION_VERDICT_LABELS[verdict];
	};
	return (
		<>
			<PanelGrid label="Questions">
				<Panel
					icon={ListChecksIcon}
					title={`Questions (${rows.length} of ${allRows.length})`}
					titleId="experiment-questions-title"
					aside={
						<div className="question-grid-tools">
							<Switch
								name="experiment_question_filter"
								label="Show questions"
								options={QUESTION_FILTERS}
								value={filter}
								onChange={(questions) => onSearch({ questions })}
							/>
							<Switch
								name="experiment_question_order"
								label="Order"
								options={QUESTION_ORDERS}
								value={order}
								onChange={(nextOrder) => onSearch({ order: nextOrder })}
							/>
						</div>
					}
				>
					<p className="verdict-details">
						{`Contenders disagree on ${countText(disagreeCount, "question", "questions")}, and nobody is right on ${nobodyRightCount}.`}
					</p>
					{rows.length === 0 ? (
						<EmptyState icon={ListFilterIcon} title="No question matches">
							No question matches this filter. Show all questions to see every
							answer.
						</EmptyState>
					) : (
						<Table
							className="question-grid"
							containerClassName="table-scroll-capped question-grid-scroll"
						>
							<caption className="sr-only">
								Questions with the score of each contender
							</caption>
							<TableHeader>
								<TableRow>
									<TableHead scope="col" icon={DocumentIcon}>
										Question
									</TableHead>
									{contenders.map((contender) => (
										<TableHead
											key={contender.contender_id}
											scope="col"
											className="question-grid-score"
											title={nameOf(contender.contender_id)}
										>
											{nameOf(contender.contender_id)}
										</TableHead>
									))}
									<TableHead scope="col" className="question-grid-action">
										<span className="sr-only">Actions</span>
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{rows.map((row, position) => {
									const startsCategory =
										showsCategories &&
										row.category !== null &&
										row.category !== rows[position - 1]?.category;
									return (
										<Fragment key={row.caseId}>
											{startsCategory && row.category && (
												<TableRow className="category-row">
													<TableHead
														scope="colgroup"
														colSpan={contenders.length + 2}
													>
														{categoryLabel(row.category)}
													</TableHead>
												</TableRow>
											)}
											<TableRow
												data-selected={
													row.caseId === comparedCase?.case.case_id || undefined
												}
											>
												<TableCell className="question-grid-question">
													{row.question}
												</TableCell>
												{contenders.map((contender) => {
													const verdict =
														row.verdicts[contender.contender_id] ?? "pending";
													return (
														<TableCell
															key={contender.contender_id}
															className="question-grid-score mc-mono"
															data-verdict={verdict}
															title={`${nameOf(contender.contender_id)}: ${QUESTION_VERDICT_LABELS[verdict]}`}
														>
															{cellText(row, contender.contender_id)}
														</TableCell>
													);
												})}
												<TableCell className="question-grid-action">
													<div className="question-grid-actions">
														<Button
															type="button"
															variant="text"
															onClick={() => onSearch({ question: row.caseId })}
														>
															<Columns2Icon size={14} aria-hidden="true" />
															Compare
														</Button>
														<Button
															type="button"
															variant="text"
															title="Audit the baseline answer stage by stage"
															onClick={() => openAudit(row.caseId)}
														>
															<ListTreeIcon size={14} aria-hidden="true" />
															Audit
															<ArrowRightIcon size={14} aria-hidden="true" />
														</Button>
													</div>
												</TableCell>
											</TableRow>
										</Fragment>
									);
								})}
							</TableBody>
						</Table>
					)}
					<p className="hint">
						{rule === "judge"
							? "Each cell is Correct, the judge score of that answer. Violet: right, grey: wrong, coral: the run failed, hatched: not judged."
							: "Violet: every check passed, grey: a check failed, coral: the run failed."}{" "}
						Compare opens the expected answer above every answer, and Audit
						shows each stage of the baseline answer.
					</p>
				</Panel>
			</PanelGrid>
			<CompareAnswersDrawer
				experimentId={experiment.experiment_id}
				auditSearch={auditSearch}
				caseResult={comparedCase}
				contenders={contenders}
				baselineContenderId={baselineId}
				names={names}
				rule={rule}
				evaluators={evaluatorsOf(experiment)}
				onClose={() => onSearch({ question: undefined })}
			/>
		</>
	);
}
