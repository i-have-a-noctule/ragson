import {
	Check,
	CircleCheck,
	FileText,
	List,
	MessageSquare,
	Plus,
	Tag,
	X,
} from "lucide-react";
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
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { Label } from "@/shared/ui/label";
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
	useAddDatasetCase,
	useDeleteDatasetCases,
	useUpdateDatasetCase,
	useUpdateDatasetCases,
} from "../api/dataset-mutations";
import {
	type CaseTextField,
	caseDraftFrom,
	categoryChoices,
	categoryPatch,
	cellEdit,
	cellText,
	NO_CATEGORY,
	selectionState,
} from "../model/case-grid";
import { casesInCategory, categoriesOf } from "../model/dataset-cases";
import type {
	Dataset,
	DatasetCase,
	DatasetCaseDraft,
	DatasetCasePatch,
} from "../model/dataset-types";
import { categoryLabel } from "../model/query-types";

const ALL_CATEGORIES = "all-categories";
const DELETE_CONFIRMATION_LABEL = "Delete for good";

type SaveCase = (patch: DatasetCasePatch) => Promise<boolean>;

const isCommitKey = (event: KeyboardEvent<HTMLTextAreaElement>) =>
	event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing;

const CELL_CLASSES: Record<CaseTextField, string> = {
	question: "case-cell is-question",
	expected_answer: "case-cell",
	expected_source_paths: "case-cell is-paths",
};

function CaseCell({
	datasetCase,
	field,
	label,
	onSave,
}: {
	datasetCase: DatasetCase;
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
	const text = cellText(datasetCase, field);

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
		const edit = cellEdit(datasetCase, field, draft);
		if (edit.kind === "unchanged") return stopEditing();
		if (edit.kind === "invalid") return setProblem(edit.message);
		setIsSaving(true);
		const isSaved = await onSave(edit.patch);
		setIsSaving(false);
		if (isSaved) stopEditing();
	};

	if (!isEditing)
		return (
			<button
				ref={cellRef}
				type="button"
				className={CELL_CLASSES[field]}
				aria-label={`${label}: ${text || "none"}`}
				onClick={() => setDraft(text)}
			>
				{text || <span className="muted">None</span>}
			</button>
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

function CategorySelect({
	value,
	label,
	placeholder,
	disabled,
	onChange,
}: {
	value: string;
	label: string;
	placeholder?: string;
	disabled?: boolean;
	onChange: (value: string) => void;
}) {
	return (
		<Select value={value} disabled={disabled} onValueChange={onChange}>
			<SelectTrigger aria-label={label}>
				<SelectValue placeholder={placeholder} />
			</SelectTrigger>
			<SelectContent>
				<SelectItem value={NO_CATEGORY}>None</SelectItem>
				{categoryChoices(value === NO_CATEGORY ? null : value).map(
					(category) => (
						<SelectItem key={category} value={category}>
							{categoryLabel(category)}
						</SelectItem>
					),
				)}
			</SelectContent>
		</Select>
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
				<Check strokeWidth={3} />
			</span>
			<span className="sr-only">{label}</span>
		</label>
	);
}

function DraftCaseRow({
	onAdd,
}: {
	onAdd: (draft: DatasetCaseDraft) => Promise<boolean>;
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
				<Button
					type="button"
					variant="text"
					aria-label="Add case"
					disabled={isAdding}
					aria-busy={isAdding || undefined}
					onClick={() => void add()}
				>
					<Plus size={14} aria-hidden="true" />
				</Button>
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
					placeholder="policies/leave.md, ..."
					aria-label="New case expected source paths"
					onChange={(event) => setSourcePaths(event.target.value)}
					onKeyDown={submitOnEnter}
				/>
			</TableCell>
		</TableRow>
	);
}

export function CaseGrid({ dataset }: { dataset: Dataset }) {
	const datasetId = dataset.dataset_id;
	const addCase = useAddDatasetCase(datasetId);
	const updateCase = useUpdateDatasetCase(datasetId);
	const updateCases = useUpdateDatasetCases(datasetId);
	const deleteCases = useDeleteDatasetCases(datasetId);
	const [category, setCategory] = useState(ALL_CATEGORIES);
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const categories = categoriesOf(dataset.cases);
	const activeCategory = categories.includes(category)
		? category
		: ALL_CATEGORIES;
	const shownCases = casesInCategory(
		dataset.cases,
		activeCategory === ALL_CATEGORIES ? null : activeCategory,
	);
	const shownIds = shownCases.map((datasetCase) => datasetCase.case_id);
	const chosenIds = shownIds.filter((caseId) => selectedIds.includes(caseId));
	const selection = selectionState(selectedIds, shownIds);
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

	const saveCase = (caseId: string) => (patch: DatasetCasePatch) =>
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
		<section className="block" aria-labelledby="dataset-cases-title">
			<div className="block-head">
				<h2 className="panel-title" id="dataset-cases-title">
					<List className="title-icon" aria-hidden="true" />
					Cases <span className="tag">{formatInt(dataset.cases.length)}</span>
				</h2>
				<p className="hint">
					Select a cell to edit it; Enter saves, Shift+Enter adds a line and
					Escape cancels. Expected source paths are relative to the knowledge
					base folder and separated by commas, for example
					policies/paid-time-off-policy.md. Paths that a knowledge base does not
					have are skipped when an experiment runs on it.
				</p>
				<p className="hint" role="status">
					{isSaving ? "Saving" : "All changes saved"}
				</p>
			</div>
			{categories.length > 0 && (
				<div className="field">
					<Label htmlFor="dataset-category-filter">Category</Label>
					<Select value={activeCategory} onValueChange={setCategory}>
						<SelectTrigger id="dataset-category-filter">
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
			{chosenIds.length > 0 && (
				<div
					className="case-selection"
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
						label={`Delete ${formatInt(chosenIds.length)}`}
						confirmLabel={DELETE_CONFIRMATION_LABEL}
						disabled={isSaving}
						onConfirm={deleteChosen}
					/>
					<Button
						type="button"
						variant="text"
						aria-label="Clear selection"
						onClick={() => setSelectedIds([])}
					>
						<X size={14} aria-hidden="true" />
					</Button>
				</div>
			)}
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<Table className="case-grid" containerClassName="table-scroll-capped">
				<caption className="sr-only">
					Questions with their expected answers. Each cell can be edited.
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" className="case-select">
							{shownCases.length > 0 && (
								<RowCheckbox
									label="Select every shown case"
									checked={selection === "all"}
									indeterminate={selection === "some"}
									onChange={(isChecked) =>
										setSelectedIds(isChecked ? shownIds : [])
									}
								/>
							)}
						</TableHead>
						<TableHead scope="col" icon={MessageSquare}>
							Question
						</TableHead>
						<TableHead scope="col" icon={CircleCheck}>
							Expected answer
						</TableHead>
						<TableHead scope="col" className="case-category" icon={Tag}>
							Category
						</TableHead>
						<TableHead scope="col" icon={FileText}>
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
					{shownCases.map((datasetCase, position) => {
						const isSelected = selectedIds.includes(datasetCase.case_id);
						const rowLabel = `case ${position + 1}`;
						return (
							<TableRow
								key={datasetCase.case_id}
								data-selected={isSelected ? "" : undefined}
							>
								<TableCell className="case-select">
									<RowCheckbox
										label={`Select ${rowLabel}`}
										checked={isSelected}
										onChange={(isChecked) =>
											setSelectedIds((current) =>
												toggled(current, datasetCase.case_id, isChecked),
											)
										}
									/>
								</TableCell>
								<TableCell>
									<CaseCell
										datasetCase={datasetCase}
										field="question"
										label={`Question of ${rowLabel}`}
										onSave={saveCase(datasetCase.case_id)}
									/>
								</TableCell>
								<TableCell>
									<CaseCell
										datasetCase={datasetCase}
										field="expected_answer"
										label={`Expected answer of ${rowLabel}`}
										onSave={saveCase(datasetCase.case_id)}
									/>
								</TableCell>
								<TableCell className="case-category">
									<CategorySelect
										value={datasetCase.category ?? NO_CATEGORY}
										label={`Category of ${rowLabel}`}
										onChange={(value) =>
											void saveCase(datasetCase.case_id)(categoryPatch(value))
										}
									/>
								</TableCell>
								<TableCell>
									<CaseCell
										datasetCase={datasetCase}
										field="expected_source_paths"
										label={`Expected source paths of ${rowLabel}`}
										onSave={saveCase(datasetCase.case_id)}
									/>
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
			{dataset.cases.length === 0 && (
				<p className="hint">
					No cases yet. Type the first question in the row above.
				</p>
			)}
		</section>
	);
}
