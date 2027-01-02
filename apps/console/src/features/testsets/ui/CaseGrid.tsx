import {
	type KeyboardEvent,
	type SyntheticEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { toggled } from "@/shared/lib/set-membership";
import { Alert } from "@/shared/ui/Alert";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { IconButton } from "@/shared/ui/IconButton";
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	CheckIcon,
	CircleCheckIcon,
	DocumentIcon,
	ListIcon,
	MessageSquareIcon,
	PlusIcon,
	TagIcon,
	TagsIcon,
	TrashIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import { Markdown } from "@/shared/ui/Markdown";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { Textarea } from "@/shared/ui/textarea";
import {
	useAddTestsetCase,
	useDeleteTestsetCases,
	useUpdateTestsetCase,
	useUpdateTestsetCases,
} from "../api/testset-mutations";
import {
	type CaseTextField,
	caseDraftFrom,
	categoryPatch,
	cellEdit,
	cellText,
	NO_CATEGORY,
	selectionState,
} from "../model/case-grid";
import { casePage, describeCasePage } from "../model/case-pages";
import { categoryLabel } from "../model/query-types";
import { casesInCategory, categoriesOf } from "../model/testset-cases";
import type {
	Testset,
	TestsetCase,
	TestsetCaseDraft,
	TestsetCasePatch,
} from "../model/testset-types";
import { CategorySelect } from "./CategorySelect";

const ALL_CATEGORIES = "all-categories";
const DELETE_CONFIRMATION_LABEL = "Delete for good";

type SaveCase = (patch: TestsetCasePatch) => Promise<boolean>;

const isCommitKey = (event: KeyboardEvent<HTMLTextAreaElement>) =>
	event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing;

const CELL_CLASSES: Record<CaseTextField, string> = {
	question: "case-cell is-question",
	expected_answer: "case-cell",
	expected_source_paths: "case-cell is-paths",
};

function CellText({ field, text }: { field: CaseTextField; text: string }) {
	if (!text) return <span className="muted">None</span>;
	return field === "expected_source_paths" ? text : <Markdown text={text} />;
}

function CaseCell({
	testsetCase,
	field,
	label,
	onSave,
}: {
	testsetCase: TestsetCase;
	field: CaseTextField;
	label: string;
	onSave: SaveCase;
}) {
	const [draft, setDraft] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const cellRef = useRef<HTMLButtonElement>(null);
	const fieldRef = useRef<HTMLTextAreaElement>(null);
	const hasEdited = useRef(false);
	const isEditing = draft !== null;
	const text = cellText(testsetCase, field);

	useEffect(() => {
		if (isEditing) fieldRef.current?.select();
		else if (hasEdited.current) cellRef.current?.focus();
	}, [isEditing]);

	const stopEditing = () => {
		hasEdited.current = true;
		setProblem(null);
		setDraft(null);
	};

	const commit = async () => {
		if (draft === null || isSaving) return;
		const edit = cellEdit(testsetCase, field, draft);
		if (edit.kind === "unchanged") return stopEditing();
		if (edit.kind === "invalid") return setProblem(edit.message);
		setIsSaving(true);
		const isSaved = await onSave(edit.patch);
		setIsSaving(false);
		if (isSaved) stopEditing();
	};

	// The edit button covers the cell beside the text: a button may hold only phrasing content,
	// and Markdown renders blocks.
	if (!isEditing)
		return (
			<div className={CELL_CLASSES[field]}>
				<CellText field={field} text={text} />
				<button
					ref={cellRef}
					type="button"
					className="case-cell-edit"
					aria-label={`Edit ${label}`}
					onClick={() => setDraft(text)}
				/>
			</div>
		);
	return (
		<>
			<Textarea
				ref={fieldRef}
				value={draft}
				rows={2}
				aria-label={label}
				aria-invalid={problem !== null || undefined}
				aria-busy={isSaving || undefined}
				readOnly={isSaving}
				onChange={(event) => setDraft(event.target.value)}
				onBlur={() => void commit()}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						event.preventDefault();
						stopEditing();
					} else if (isCommitKey(event)) {
						event.preventDefault();
						void commit();
					}
				}}
			/>
			{problem && (
				<p className="hint" role="alert">
					{problem}
				</p>
			)}
		</>
	);
}

function RowCheckbox({
	label,
	checked,
	indeterminate = false,
	onChange,
}: {
	label: string;
	checked: boolean;
	indeterminate?: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<label className="check-row">
			<input
				ref={(element) => {
					if (element) element.indeterminate = indeterminate;
				}}
				type="checkbox"
				checked={checked}
				onChange={(event) => onChange(event.target.checked)}
			/>
			<span className="check-box" aria-hidden="true">
				<CheckIcon strokeWidth={3} />
			</span>
			<span className="sr-only">{label}</span>
		</label>
	);
}

function DraftCaseRow({
	onAdd,
}: {
	onAdd: (draft: TestsetCaseDraft) => Promise<boolean>;
}) {
	const [question, setQuestion] = useState("");
	const [expectedAnswer, setExpectedAnswer] = useState("");
	const [category, setCategory] = useState(NO_CATEGORY);
	const [sourcePaths, setSourcePaths] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const [isAdding, setIsAdding] = useState(false);
	const questionRef = useRef<HTMLTextAreaElement>(null);

	const add = async (event?: SyntheticEvent) => {
		event?.preventDefault();
		if (isAdding) return;
		const draft = caseDraftFrom({
			question,
			expectedAnswer,
			category,
			sourcePaths,
		});
		if (!draft) {
			setProblem("Write the question and its expected answer.");
			return;
		}
		setIsAdding(true);
		const isAdded = await onAdd(draft);
		setIsAdding(false);
		if (!isAdded) return;
		setProblem(null);
		setQuestion("");
		setExpectedAnswer("");
		setCategory(NO_CATEGORY);
		setSourcePaths("");
		questionRef.current?.focus();
	};

	const submitOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (isCommitKey(event)) void add(event);
	};

	return (
		<TableRow data-draft="">
			<TableCell className="case-select">
				<IconButton
					icon={PlusIcon}
					label="Add case"
					disabled={isAdding}
					aria-busy={isAdding || undefined}
					onClick={() => void add()}
				/>
			</TableCell>
			<TableCell>
				<Textarea
					ref={questionRef}
					value={question}
					rows={1}
					placeholder="Type a question to add a case"
					aria-label="New case question"
					aria-describedby={problem ? "draft-case-problem" : undefined}
					onChange={(event) => setQuestion(event.target.value)}
					onKeyDown={submitOnEnter}
				/>
				{problem && (
					<p className="hint" id="draft-case-problem" role="alert">
						{problem}
					</p>
				)}
			</TableCell>
			<TableCell>
				<Textarea
					value={expectedAnswer}
					rows={1}
					placeholder="Expected answer"
					aria-label="New case expected answer"
					onChange={(event) => setExpectedAnswer(event.target.value)}
					onKeyDown={submitOnEnter}
				/>
			</TableCell>
			<TableCell className="case-category">
				<CategorySelect
					value={category}
					label="New case category"
					onChange={setCategory}
				/>
			</TableCell>
			<TableCell>
				<Textarea
					value={sourcePaths}
					rows={1}
					placeholder="policies/leave.pdf.md, page 4"
					aria-label="New case expected source paths"
					onChange={(event) => setSourcePaths(event.target.value)}
					onKeyDown={submitOnEnter}
				/>
			</TableCell>
		</TableRow>
	);
}

export function CaseGrid({ testset }: { testset: Testset }) {
	const testsetId = testset.testset_id;
	const addCase = useAddTestsetCase(testsetId);
	const updateCase = useUpdateTestsetCase(testsetId);
	const updateCases = useUpdateTestsetCases(testsetId);
	const deleteCases = useDeleteTestsetCases(testsetId);
	const [category, setCategory] = useState(ALL_CATEGORIES);
	const [requestedPageIndex, setRequestedPageIndex] = useState(0);
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const categories = categoriesOf(testset.cases);
	const activeCategory = categories.includes(category)
		? category
		: ALL_CATEGORIES;
	const shownCases = casesInCategory(
		testset.cases,
		activeCategory === ALL_CATEGORIES ? null : activeCategory,
	);
	const page = casePage(shownCases, requestedPageIndex);
	const shownIds = shownCases.map((testsetCase) => testsetCase.case_id);
	const pageIds = page.cases.map((testsetCase) => testsetCase.case_id);
	const selectedIdSet = new Set(selectedIds);
	const chosenIds = shownIds.filter((caseId) => selectedIdSet.has(caseId));
	const selection = selectionState(selectedIds, pageIds);
	const isSaving =
		addCase.isPending ||
		updateCase.isPending ||
		updateCases.isPending ||
		deleteCases.isPending;

	const run = async (mutation: Promise<unknown>, fallbackMessage: string) => {
		try {
			await mutation;
			setFailureMessage(null);
			return true;
		} catch (error) {
			setFailureMessage(messageOf(error, fallbackMessage));
			return false;
		}
	};

	const saveCase = (caseId: string) => (patch: TestsetCasePatch) =>
		run(updateCase.mutateAsync({ caseId, patch }), "Could not save the case.");

	const categorizeChosen = async (value: string) => {
		await run(
			updateCases.mutateAsync({
				caseIds: chosenIds,
				patch: categoryPatch(value),
			}),
			"Could not change every category.",
		);
	};

	const deleteChosen = async () => {
		const isDeleted = await run(
			deleteCases.mutateAsync(chosenIds),
			"Could not delete every case.",
		);
		if (isDeleted) setSelectedIds([]);
	};

	return (
		<section className="block" aria-labelledby="testset-cases-title">
			<div className="block-head">
				<h2 className="panel-title" id="testset-cases-title">
					<ListIcon className="title-icon" aria-hidden="true" />
					Cases <span className="tag">{formatInt(testset.cases.length)}</span>
				</h2>
				<p className="hint">
					Select a cell to edit it. Enter saves, Shift+Enter adds a line, Escape
					cancels. Source paths are files of the knowledge base, separated by
					commas. End with a page, such as page 4, when one page of the first
					file holds the answer.
				</p>
				<p className="hint" role="status">
					{isSaving ? "Saving" : "All changes saved"}
				</p>
			</div>
			{categories.length > 0 && (
				<div className="field">
					<Label htmlFor="testset-category-filter" icon={TagsIcon}>
						Category
					</Label>
					<Select
						value={activeCategory}
						onValueChange={(chosenCategory) => {
							setCategory(chosenCategory);
							setRequestedPageIndex(0);
						}}
					>
						<SelectTrigger id="testset-category-filter">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={ALL_CATEGORIES}>All categories</SelectItem>
							{categories.map((categoryName) => (
								<SelectItem key={categoryName} value={categoryName}>
									{categoryLabel(categoryName)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			)}
			{chosenIds.length > 0 ? (
				<div
					className="case-selection"
					data-selecting=""
					role="toolbar"
					aria-label="Selected cases"
				>
					<span className="label">{formatInt(chosenIds.length)} selected</span>
					<CategorySelect
						value=""
						label="Set the category of the selected cases"
						placeholder="Set category"
						disabled={isSaving}
						onChange={(value) => void categorizeChosen(value)}
					/>
					<ConfirmButton
						labelIcon={TrashIcon}
						tone="danger"
						variant="quiet"
						label={`Delete ${formatInt(chosenIds.length)}`}
						confirmLabel={DELETE_CONFIRMATION_LABEL}
						disabled={isSaving}
						onConfirm={deleteChosen}
					/>
					<IconButton
						icon={XIcon}
						label="Clear selection"
						onClick={() => setSelectedIds([])}
					/>
				</div>
			) : (
				shownIds.length > 0 && (
					<div className="case-selection">
						<span className="hint">
							Select cases to change their category or delete them.
						</span>
					</div>
				)
			)}
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<Table
				className="case-grid"
				containerClassName="table-scroll-capped case-grid-scroll"
			>
				<caption className="sr-only">
					Questions with their expected answers. Each cell can be edited.
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" className="case-select">
							{shownCases.length > 0 && (
								<RowCheckbox
									label="Select every case on this page"
									checked={selection === "all"}
									indeterminate={selection === "some"}
									onChange={(isChecked) =>
										setSelectedIds((current) =>
											isChecked
												? [...new Set([...current, ...pageIds])]
												: current.filter((caseId) => !pageIds.includes(caseId)),
										)
									}
								/>
							)}
						</TableHead>
						<TableHead scope="col" icon={MessageSquareIcon}>
							Question
						</TableHead>
						<TableHead scope="col" icon={CircleCheckIcon}>
							Expected answer
						</TableHead>
						<TableHead scope="col" className="case-category" icon={TagIcon}>
							Category
						</TableHead>
						<TableHead scope="col" icon={DocumentIcon}>
							Source paths
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					<DraftCaseRow
						onAdd={(draft) =>
							run(addCase.mutateAsync(draft), "Could not add the case.")
						}
					/>
					{page.cases.map((testsetCase, position) => {
						const isSelected = selectedIdSet.has(testsetCase.case_id);
						const rowLabel = `case ${page.firstPosition + position}`;
						return (
							<TableRow
								key={testsetCase.case_id}
								data-selected={isSelected ? "" : undefined}
							>
								<TableCell className="case-select">
									<RowCheckbox
										label={`Select ${rowLabel}`}
										checked={isSelected}
										onChange={(isChecked) =>
											setSelectedIds((current) =>
												toggled(current, testsetCase.case_id, isChecked),
											)
										}
									/>
								</TableCell>
								<TableCell>
									<CaseCell
										testsetCase={testsetCase}
										field="question"
										label={`Question of ${rowLabel}`}
										onSave={saveCase(testsetCase.case_id)}
									/>
								</TableCell>
								<TableCell>
									<CaseCell
										testsetCase={testsetCase}
										field="expected_answer"
										label={`Expected answer of ${rowLabel}`}
										onSave={saveCase(testsetCase.case_id)}
									/>
								</TableCell>
								<TableCell className="case-category">
									<CategorySelect
										value={testsetCase.category ?? NO_CATEGORY}
										label={`Category of ${rowLabel}`}
										onChange={(value) =>
											void saveCase(testsetCase.case_id)(categoryPatch(value))
										}
									/>
								</TableCell>
								<TableCell>
									<CaseCell
										testsetCase={testsetCase}
										field="expected_source_paths"
										label={`Expected source paths of ${rowLabel}`}
										onSave={saveCase(testsetCase.case_id)}
									/>
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
			{page.pageCount > 1 && (
				<nav className="case-pager" aria-label="Case pages">
					<IconButton
						icon={ArrowLeftIcon}
						label="Previous cases"
						disabled={page.pageIndex === 0}
						onClick={() => setRequestedPageIndex(page.pageIndex - 1)}
					/>
					<span className="hint" role="status">
						{describeCasePage(page, shownCases.length)}
					</span>
					<IconButton
						icon={ArrowRightIcon}
						label="Next cases"
						disabled={page.pageIndex === page.pageCount - 1}
						onClick={() => setRequestedPageIndex(page.pageIndex + 1)}
					/>
				</nav>
			)}
			{testset.cases.length === 0 && (
				<p className="hint">
					No cases yet. Type the first question in the row above.
				</p>
			)}
		</section>
	);
}
