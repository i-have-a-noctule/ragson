import type { UseQueryResult } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { categoryHint, categoryLabel } from "@/features/testsets";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import {
	ArrowLeftRightIcon,
	ArrowRightIcon,
	Columns2Icon,
	GaugeIcon,
	InfoIcon,
	LayoutGridIcon,
	ListChecksIcon,
} from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { categoriesOf } from "../model/category-comparison";
import {
	type CategoryMeasure,
	type CategoryMeasureGroup,
	categoryMeasureGroups,
	categoryMeasureOf,
	GRADE_LABELS,
	gradeScaleText,
	helpersOf,
	listed,
	missedQuestions,
	type ReportCardCategory,
	type ReportCardCell,
	reportCardOf,
	WIN_RATE_MEASURE,
	weakSpotsOf,
} from "../model/category-report-card";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
import { isExperimentActive } from "../model/experiment-status";
import type {
	Experiment,
	ExperimentReport,
	TieBreak,
} from "../model/experiment-types";
import { QUESTION_VERDICT_LABELS } from "../model/question-inspector";
import { ReportGate } from "./ReportGate";

type NameOf = (contenderId: string) => string;

const questionCount = (count: number) =>
	`${count} ${count === 1 ? "question" : "questions"}`;

function MeasurePicker({
	groups,
	measure,
	onSearch,
	onExplain,
}: {
	groups: readonly CategoryMeasureGroup[];
	measure: CategoryMeasure;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
	onExplain: (metric: string) => void;
}) {
	return (
		<span className="category-metric-picker">
			<Label htmlFor="experiment-category-metric" icon={GaugeIcon}>
				Compare by
			</Label>
			<Select
				value={measure.id}
				onValueChange={(metric) => onSearch({ metric })}
			>
				<SelectTrigger id="experiment-category-metric">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{groups.map((group) => (
						<SelectGroup key={group.label}>
							<SelectLabel>{group.label}</SelectLabel>
							{group.measures.map((option) => (
								<SelectItem key={option.id} value={option.id}>
									{option.label}
								</SelectItem>
							))}
						</SelectGroup>
					))}
				</SelectContent>
			</Select>
			<IconButton
				icon={InfoIcon}
				label={`How ${measure.label} works`}
				onClick={() => onExplain(measure.explainTopic)}
			/>
		</span>
	);
}

/** What one contender got wrong in one category; a question opens every answer to it. */
function CellQuestions({
	category,
	contenderId,
	contenderIds,
	nameOf,
	onSearch,
}: {
	category: ReportCardCategory;
	contenderId: string;
	contenderIds: readonly string[];
	nameOf: NameOf;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
}) {
	const missed = missedQuestions(category, contenderId);
	const helpers = helpersOf(missed, contenderIds, contenderId).map(nameOf);
	const total = questionCount(category.questions.length);
	const shown = missed.length > 0 ? missed : category.questions;
	return (
		<div className="report-card-detail">
			<p>
				<strong>{`${nameOf(contenderId)} on ${categoryLabel(category.id)}: `}</strong>
				{missed.length === 0
					? `right on all ${total}.`
					: `${missed.length} of ${total} not right. ${helpers.length > 0 ? `${listed(helpers)} got some of them right.` : "Nobody got them right."}`}
			</p>
			<ul className="report-card-questions scroll-visible">
				{shown.map((row) => (
					<li key={row.caseId}>
						<span className="report-card-question">{row.question}</span>
						<span
							className="tag answer-verdict"
							data-verdict={row.verdicts[contenderId]}
						>
							{QUESTION_VERDICT_LABELS[row.verdicts[contenderId] ?? "pending"]}
						</span>
						<Button
							type="button"
							variant="text"
							onClick={() => onSearch({ question: row.caseId })}
						>
							<Columns2Icon size={14} aria-hidden="true" />
							Compare
						</Button>
					</li>
				))}
			</ul>
		</div>
	);
}

function CategoryName({ category }: { category: ReportCardCategory }) {
	const hint = categoryHint(category.id);
	return (
		<span className="report-card-category">
			<strong>{categoryLabel(category.id)}</strong>
			{hint && <span>{hint}</span>}
			<span>{questionCount(category.questions.length)}</span>
		</span>
	);
}

interface PickedCell {
	categoryId: string;
	contenderId: string;
}

/** Strong, Mixed or Weak in every cell: the word first, then the number. */
function ReportCard({
	categories,
	contenderIds,
	isTurned,
	nameOf,
	onSearch,
}: {
	categories: readonly ReportCardCategory[];
	contenderIds: readonly string[];
	/** Contenders on the rows and categories on the columns. */
	isTurned: boolean;
	nameOf: NameOf;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
}) {
	const [picked, setPicked] = useState<PickedCell | null>(null);
	const cellOf = (category: ReportCardCategory, contenderId: string) =>
		category.cells.find((cell) => cell.contenderId === contenderId);
	const pickedCategory = categories.find(
		(category) => category.id === picked?.categoryId,
	);
	const cellButton = (
		category: ReportCardCategory,
		cell: ReportCardCell | undefined,
	) => {
		if (!cell) return null;
		const { contenderId } = cell;
		const isPicked =
			picked?.categoryId === category.id && picked.contenderId === contenderId;
		const contenderName = nameOf(contenderId);
		return (
			<button
				key={`${category.id}|${contenderId}`}
				type="button"
				className="report-card-cell"
				data-grade={cell.grade}
				aria-expanded={isPicked}
				aria-label={`${contenderName} on ${categoryLabel(category.id)}: ${GRADE_LABELS[cell.grade]}, ${cell.text}`}
				onClick={() =>
					setPicked(isPicked ? null : { categoryId: category.id, contenderId })
				}
			>
				<span className="report-card-cell-name" aria-hidden="true">
					{isTurned ? categoryLabel(category.id) : contenderName}
				</span>
				<strong>{GRADE_LABELS[cell.grade]}</strong>
				<span className="mc-mono">{cell.text}</span>
			</button>
		);
	};
	const detail = picked && pickedCategory && (
		<CellQuestions
			category={pickedCategory}
			contenderId={picked.contenderId}
			contenderIds={contenderIds}
			nameOf={nameOf}
			onSearch={onSearch}
		/>
	);
	return (
		<div
			className="report-card"
			style={{
				"--columns": isTurned ? categories.length : contenderIds.length,
			}}
		>
			<div className="report-card-row report-card-head">
				<span>{isTurned ? "Contender" : "Category"}</span>
				{isTurned
					? categories.map((category) => (
							<strong key={category.id}>{categoryLabel(category.id)}</strong>
						))
					: contenderIds.map((contenderId) => (
							<strong key={contenderId}>{nameOf(contenderId)}</strong>
						))}
			</div>
			{isTurned
				? contenderIds.map((contenderId) => (
						<Fragment key={contenderId}>
							<div className="report-card-row">
								<strong className="report-card-contender">
									{nameOf(contenderId)}
								</strong>
								{categories.map((category) =>
									cellButton(category, cellOf(category, contenderId)),
								)}
							</div>
							{picked?.contenderId === contenderId && detail}
						</Fragment>
					))
				: categories.map((category) => (
						<Fragment key={category.id}>
							<div className="report-card-row">
								<CategoryName category={category} />
								{contenderIds.map((contenderId) =>
									cellButton(category, cellOf(category, contenderId)),
								)}
							</div>
							{picked?.categoryId === category.id && detail}
						</Fragment>
					))}
		</div>
	);
}

function weakSpotText(
	categories: readonly ReportCardCategory[],
	nameOf: NameOf,
): string {
	const spots = weakSpotsOf(categories).map(({ contenderId, categoryIds }) =>
		categoryIds.length === categories.length
			? `${nameOf(contenderId)} on every category`
			: `${nameOf(contenderId)} on ${listed(categoryIds.map(categoryLabel))}`,
	);
	return spots.length > 0
		? `Weak spots: ${spots.join("; ")}.`
		: "No contender is weak in any category.";
}

interface CategoriesViewProps {
	experiment: Experiment;
	reportQuery: UseQueryResult<ExperimentReport>;
	names: ReadonlyMap<string, string>;
	metric: string | undefined;
	tieBreak: TieBreak;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
	onExplain: (metric: string) => void;
}

/** The report card: how good each contender is at each category of question. */
export function CategoriesView({
	experiment,
	reportQuery,
	names,
	metric,
	tieBreak,
	onSearch,
	onExplain,
}: CategoriesViewProps) {
	const [isTurned, setIsTurned] = useState(false);
	const groups = categoryMeasureGroups(experiment, tieBreak);
	const measure = categoryMeasureOf(groups, metric);
	if (categoriesOf(experiment).length === 0 || !measure)
		return (
			<EmptyState icon={LayoutGridIcon} title="This test set has no categories">
				Give the test set cases a category to compare the contenders per
				category.
			</EmptyState>
		);
	const nameOf: NameOf = (contenderId) => names.get(contenderId) ?? contenderId;
	const contenderIds = experiment.contenders.map(
		(contender) => contender.contender_id,
	);
	const cardFor = (report: ExperimentReport | undefined) => {
		const categories = reportCardOf(experiment, measure, report);
		return (
			<>
				<p className="report-card-lead">
					{isExperimentActive(experiment.status)
						? "The experiment still runs. Each cell counts only the answers so far."
						: weakSpotText(categories, nameOf)}
				</p>
				<ReportCard
					categories={categories}
					contenderIds={contenderIds}
					isTurned={isTurned}
					nameOf={nameOf}
					onSearch={onSearch}
				/>
			</>
		);
	};
	const isWinRate = measure.id === WIN_RATE_MEASURE;
	return (
		<PanelGrid label="Categories">
			<Panel
				icon={ListChecksIcon}
				title="Report card"
				titleId="experiment-report-card-title"
				className="report-card-panel"
				aside={
					<span className="report-card-tools">
						<Button
							type="button"
							variant="quiet"
							aria-pressed={isTurned}
							onClick={() => setIsTurned(!isTurned)}
						>
							<ArrowLeftRightIcon size={14} aria-hidden="true" />
							Swap rows and columns
						</Button>
						<MeasurePicker
							groups={groups}
							measure={measure}
							onSearch={onSearch}
							onExplain={onExplain}
						/>
					</span>
				}
			>
				{isWinRate ? (
					<ReportGate query={reportQuery} label="Loading the win rates">
						{cardFor}
					</ReportGate>
				) : (
					cardFor(undefined)
				)}
				<p className="hint">
					{`${measure.meaning} ${gradeScaleText(measure)} Select a cell to see what it got wrong.`}
				</p>
				{isWinRate && (
					<Button
						type="button"
						variant="text"
						onClick={() => onSearch({ view: "head_to_head" })}
					>
						Change who wins a tie
						<ArrowRightIcon size={14} aria-hidden="true" />
					</Button>
				)}
			</Panel>
		</PanelGrid>
	);
}
