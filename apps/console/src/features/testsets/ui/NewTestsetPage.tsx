import { Link, useNavigate } from "@tanstack/react-router";
import { type ChangeEvent, type SyntheticEvent, useState } from "react";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import { CodingAgentOption } from "@/features/mcp";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { ChoiceCard } from "@/shared/ui/ChoiceCard";
import {
	AlignLeftIcon,
	ArrowRightIcon,
	DatabaseIcon,
	DownloadIcon,
	FileUpIcon,
	type IconComponent,
	LayersIcon,
	ListChecksIcon,
	PencilIcon,
	PlusIcon,
	SparklesIcon,
	TagIcon,
	UploadIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StepBar } from "@/shared/ui/StepBar";
import { Textarea } from "@/shared/ui/textarea";
import {
	useCreateTestset,
	useImportTestsetFile,
} from "../api/testset-mutations";
import {
	type CaseDraftProblem,
	type CaseDraftRow,
	emptyCaseDraftRow,
	readCaseDraftRows,
} from "../model/case-drafts";
import {
	CASE_TEMPLATE_FILE_NAME,
	caseTemplateHref,
} from "../model/case-template";
import {
	DEFAULT_NEW_TESTSET_METHOD,
	type NewTestsetMethod,
	type NewTestsetSearch,
	newTestsetProblem,
	TESTSET_DESCRIPTION_MAXIMUM_LENGTH,
	TESTSET_NAME_MAXIMUM_LENGTH,
	testsetAgentPrompt,
} from "../model/new-testset";
import {
	checkTestsetFile,
	type TestsetFileCheck,
} from "../model/testset-file-check";
import {
	TESTSET_FILE_ACCEPT,
	testsetNameFromFile,
} from "../model/testset-upload";
import { CaseDraftRows } from "./CaseDraftRows";
import { CaseFieldsGuide } from "./CaseFieldsGuide";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";
import { TestsetFileCheckSummary } from "./TestsetFileCheckSummary";

const METHOD_GROUP_NAME = "new-testset-method";

interface MethodCard {
	value: Exclude<NewTestsetMethod, "coding_agent">;
	icon: IconComponent;
	title: string;
	summary: string;
	facts: readonly string[];
}

const METHOD_CARDS: readonly MethodCard[] = [
	{
		value: "generate",
		icon: SparklesIcon,
		title: "Generate with Ragson's agent",
		summary:
			"Uses your default language model: reads the knowledge base, plans a mix of question types and keeps only the cases it can quote.",
		facts: ["Paid calls, shown on the next step"],
	},
	{
		value: "import",
		icon: UploadIcon,
		title: "Import a file",
		summary:
			"A CSV file with one case per row, from the template, or a JSON file from Export JSON.",
		facts: ["CSV or JSON"],
	},
	{
		value: "empty",
		icon: PencilIcon,
		title: "Write cases by hand",
		summary:
			"Type the cases here, one at a time, with the same fields as the case grid.",
		facts: ["No model calls"],
	},
];

function NewTestsetForm({ search }: { search: NewTestsetSearch }) {
	const navigate = useNavigate();
	const createTestset = useCreateTestset();
	const importTestsetFile = useImportTestsetFile();
	const [knowledgeBaseId, setKnowledgeBaseId] = useState(
		search.knowledgeBaseId ?? null,
	);
	const [method, setMethod] = useState(
		search.method ?? DEFAULT_NEW_TESTSET_METHOD,
	);
	const [file, setFile] = useState<File | null>(null);
	const [fileCheck, setFileCheck] = useState<TestsetFileCheck | null>(null);
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [caseRows, setCaseRows] = useState<CaseDraftRow[]>(() => [
		emptyCaseDraftRow(crypto.randomUUID()),
	]);
	const [caseProblems, setCaseProblems] = useState<CaseDraftProblem[]>([]);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const isWorking = createTestset.isPending || importTestsetFile.isPending;
	const knowledgeBases = useKnowledgeBases();
	const chosenKnowledgeBase = knowledgeBases.data?.find(
		({ id }) => id === knowledgeBaseId,
	);
	const agentPrompt = testsetAgentPrompt(
		chosenKnowledgeBase
			? displayNameOf(chosenKnowledgeBase)
			: (knowledgeBaseId ?? null),
	);

	const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
		const chosenFile = event.currentTarget.files?.[0] ?? null;
		setFile(chosenFile);
		setFileCheck(null);
		setFailureMessage(null);
		if (!chosenFile) return;
		if (!name.trim()) setName(testsetNameFromFile(chosenFile.name));
		setFileCheck(checkTestsetFile(chosenFile.name, await chosenFile.text()));
	};

	// Once problems show, they follow the typing, so a fixed field loses its error at once.
	const changeCaseRows = (rows: CaseDraftRow[]) => {
		setCaseRows(rows);
		if (caseProblems.length) setCaseProblems(readCaseDraftRows(rows).problems);
	};

	const openTestset = (testsetId: string) =>
		navigate({ to: "/testsets/$testsetId", params: { testsetId } });

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (method === "coding_agent") return;
		const problem = newTestsetProblem({
			method,
			knowledgeBaseId,
			hasFile: file !== null,
			fileErrorCount: fileCheck?.errors.length ?? 0,
			name,
		});
		if (problem || !knowledgeBaseId) {
			setFailureMessage(problem);
			return;
		}
		const typedCases = readCaseDraftRows(caseRows);
		if (method === "empty") {
			setCaseProblems(typedCases.problems);
			if (typedCases.problems.length) {
				setFailureMessage(typedCases.problems[0].message);
				return;
			}
		}
		setFailureMessage(null);
		try {
			if (method === "generate") {
				await navigate({
					to: "/testsets/generate",
					search: { knowledgeBaseId, from: "new" },
				});
			} else if (method === "import" && file) {
				const testset = await importTestsetFile.mutateAsync({
					file,
					knowledgeBaseId,
					name,
				});
				await openTestset(testset.testset_id);
			} else {
				const testset = await createTestset.mutateAsync({
					name: name.trim(),
					description: description.trim(),
					knowledge_base_ids: [knowledgeBaseId],
					cases: typedCases.cases,
				});
				await openTestset(testset.testset_id);
			}
		} catch (error) {
			setFailureMessage(
				messageOf(
					error,
					method === "import"
						? "Could not import the file."
						: "Could not create the test set.",
				),
			);
		}
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="new-testset-step-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<div className="form-step-heading">
						{method === "generate" && (
							<span className="form-step-number">Step 1 of 2</span>
						)}
						<h2 className="panel-title" id="new-testset-step-title">
							<ListChecksIcon className="title-icon" aria-hidden="true" />
							Where do the cases come from?
						</h2>
					</div>
				}
				actions={
					<>
						<Button asChild variant="quiet">
							<Link to="/testsets">Cancel</Link>
						</Button>
						{method !== "coding_agent" && (
							<Button
								type="submit"
								variant="primary"
								disabled={
									isWorking ||
									(method === "import" && (fileCheck?.errors.length ?? 0) > 0)
								}
								aria-busy={isWorking || undefined}
							>
								{method === "generate" && (
									<>
										Continue
										<ArrowRightIcon size={14} aria-hidden="true" />
									</>
								)}
								{method === "import" && (
									<>
										<UploadIcon size={14} aria-hidden="true" />
										{isWorking ? "Importing file" : "Import file"}
									</>
								)}
								{method === "empty" && (
									<>
										<PlusIcon size={14} aria-hidden="true" />
										{isWorking ? "Creating test set" : "Create test set"}
									</>
								)}
							</Button>
						)}
					</>
				}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<fieldset className="field">
				<legend className="field-label">
					<LayersIcon className="field-label-icon" aria-hidden="true" />
					Knowledge base
				</legend>
				<KnowledgeBaseSelect
					id="new-testset-knowledge-base"
					value={knowledgeBaseId}
					disabled={isWorking}
					onChange={setKnowledgeBaseId}
				/>
				<p className="hint">
					The questions are about this knowledge base, and experiments run them
					on it.
				</p>
			</fieldset>
			<fieldset className="field">
				<legend className="field-label">
					<ListChecksIcon className="field-label-icon" aria-hidden="true" />
					How do you want to fill it?
				</legend>
				<div className="choice-grid">
					<CodingAgentOption
						name={METHOD_GROUP_NAME}
						value="coding_agent"
						checked={method === "coding_agent"}
						disabled={isWorking}
						summary="Your agent asks you the open choices, then writes the cases through MCP."
						prompt={agentPrompt}
						onChoose={() => setMethod("coding_agent")}
					/>
					{METHOD_CARDS.map(({ value, icon: Icon, title, summary, facts }) => (
						<ChoiceCard
							key={value}
							name={METHOD_GROUP_NAME}
							value={value}
							checked={method === value}
							disabled={isWorking}
							icon={<Icon aria-hidden="true" />}
							title={title}
							summary={summary}
							facts={facts}
							onChoose={() => setMethod(value)}
						/>
					))}
				</div>
			</fieldset>
			{method === "generate" && (
				<p className="hint">
					Next you pick the language model and the depth: Quick, Balanced or
					Extensive.
				</p>
			)}
			{method === "import" && (
				<>
					<div className="file-template">
						<p className="hint">
							Start from the template: it has every column and three example
							cases to replace.
						</p>
						<Button asChild variant="text">
							<a href={caseTemplateHref()} download={CASE_TEMPLATE_FILE_NAME}>
								<DownloadIcon size={14} aria-hidden="true" />
								Download CSV template
							</a>
						</Button>
					</div>
					<div className="field">
						<Label htmlFor="new-testset-file" icon={FileUpIcon}>
							Test set file
						</Label>
						<Input
							id="new-testset-file"
							type="file"
							accept={TESTSET_FILE_ACCEPT}
							disabled={isWorking}
							aria-describedby="new-testset-file-hint"
							onChange={(event) => void chooseFile(event)}
						/>
						<p className="hint" id="new-testset-file-hint">
							The file is checked here before anything is uploaded.
						</p>
						{file && fileCheck && (
							<TestsetFileCheckSummary
								check={fileCheck}
								rowLabel={
									file.name.toLowerCase().endsWith(".json") ? "Case" : "Row"
								}
							/>
						)}
					</div>
					<div className="field">
						<Label htmlFor="new-testset-import-name" icon={TagIcon}>
							Test set name
						</Label>
						<Input
							id="new-testset-import-name"
							value={name}
							maxLength={TESTSET_NAME_MAXIMUM_LENGTH}
							placeholder="Defaults to the file name"
							disabled={isWorking}
							aria-describedby="new-testset-import-name-hint"
							onChange={(event) => setName(event.target.value)}
						/>
						<p className="hint" id="new-testset-import-name-hint">
							Shows on Test sets and in the test set picker of New experiment.
						</p>
					</div>
					<CaseFieldsGuide />
				</>
			)}
			{method === "empty" && (
				<>
					<div className="field">
						<Label htmlFor="new-testset-name" icon={TagIcon}>
							Test set name
						</Label>
						<Input
							id="new-testset-name"
							value={name}
							maxLength={TESTSET_NAME_MAXIMUM_LENGTH}
							required
							disabled={isWorking}
							aria-describedby="new-testset-name-hint"
							onChange={(event) => setName(event.target.value)}
						/>
						<p className="hint" id="new-testset-name-hint">
							Shows on Test sets and in the test set picker of New experiment.
						</p>
					</div>
					<div className="field">
						<Label htmlFor="new-testset-description" icon={AlignLeftIcon}>
							Test set description
						</Label>
						<Textarea
							id="new-testset-description"
							value={description}
							maxLength={TESTSET_DESCRIPTION_MAXIMUM_LENGTH}
							disabled={isWorking}
							onChange={(event) => setDescription(event.target.value)}
						/>
					</div>
					<CaseDraftRows
						rows={caseRows}
						problems={caseProblems}
						disabled={isWorking}
						onRowsChange={changeCaseRows}
					/>
				</>
			)}
		</form>
	);
}

/** Level 2 of the Testsets section: the screen that the New testset action opens. */
export function NewTestsetPage({ search }: { search: NewTestsetSearch }) {
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="new-testset-title">
				<BackLink to="/testsets" label="Test sets" />
				<PageHeader
					icon={DatabaseIcon}
					title="New test set"
					titleId="new-testset-title"
					description="Questions with expected answers about one knowledge base."
				/>
			</section>
			<NewTestsetForm search={search} />
		</div>
	);
}
