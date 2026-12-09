import { Columns2, FileText, ListChecks, ListFilter } from "lucide-react";
import { Fragment } from "react";
import { useStrategyDirectory } from "@/features/strategies";
import { categoryLabel } from "@/features/testsets";
import { formatScore } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { contenderLabel } from "../model/contender-labels";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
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
const SCORE_DECIMAL_PLACES = 2;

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
	filter: QuestionFilter | undefined;
	order: QuestionOrder | undefined;
	comparedQuestionId: string | undefined;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
}

/** Every question with the score of each contender; Compare opens its answers side by side. */
export function QuestionsView({
	experiment,
	rule,
	filter = DEFAULT_FILTER,
	order = DEFAULT_ORDER,
	comparedQuestionId,
	onSearch,
}: QuestionsViewProps) {
	const directory = useStrategyDirectory();
	const { contenders, cases } = experiment;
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
			<EmptyState icon={FileText} title="No questions">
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
			return formatScore(score, SCORE_DECIMAL_PLACES);
		return QUESTION_VERDICT_LABELS[verdict];
	};
	return (
		<>
			<PanelGrid label="Questions">
				<Panel
					icon={ListChecks}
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
						<EmptyState icon={ListFilter} title="No question matches">
							No question matches this filter. Show all questions to see every
							answer.
						</EmptyState>
					) : (
						<Table
							className="question-grid"
							containerClassName="table-scroll-capped"
						>
							<caption className="sr-only">
								Questions with the score of each contender
							</caption>
							<TableHeader>
								<TableRow>
									<TableHead scope="col" icon={FileText}>
										Question
									</TableHead>
									{contenders.map((contender, position) => (
										<TableHead
											key={contender.contender_id}
											scope="col"
											className="question-grid-score"
										>
											<span className="mc-mono mc-sub">{position + 1}.</span>{" "}
											{contenderLabel(contender, directory)}
										</TableHead>
									))}
									<TableHead scope="col">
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
															title={`${contenderLabel(contender, directory)}: ${QUESTION_VERDICT_LABELS[verdict]}`}
														>
															{cellText(row, contender.contender_id)}
														</TableCell>
													);
												})}
												<TableCell className="question-grid-action">
													<Button
														type="button"
														variant="text"
														onClick={() => onSearch({ question: row.caseId })}
													>
														<Columns2 size={14} aria-hidden="true" />
														Compare
													</Button>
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
							? "The number is the judge correctness. Violet: right, coral: wrong or failed, hatched: not judged."
							: "Violet: every check passed, coral: a check failed or the run failed."}{" "}
						Compare opens the expected answer beside every answer.
					</p>
				</Panel>
			</PanelGrid>
			<CompareAnswersDrawer
				caseResult={comparedCase}
				contenders={contenders}
				rule={rule}
				onClose={() => onSearch({ question: undefined })}
			/>
		</>
	);
}
