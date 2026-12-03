import { useNavigate } from "@tanstack/react-router";
import { Hash, Layers, Sparkles, Tag } from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import {
	type ProviderSelection,
	useProviderSelections,
	useProviders,
} from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StepBar } from "@/shared/ui/StepBar";
import { useStartDatasetGeneration } from "../api/dataset-mutations";
import {
	DEFAULT_GENERATION_SIZE,
	GENERATION_SIZES,
} from "../model/generation-steps";
import { DATASET_NAME_MAXIMUM_LENGTH } from "../model/new-dataset";
import { GenerationProgress } from "./GenerationProgress";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";
import { LanguageModelPicker } from "./LanguageModelPicker";

const SAVED_DEFAULT = undefined;

interface DatasetGenerationPageProps {
	generationId?: string;
	knowledgeBaseId?: string;
}

function GenerationForm({
	initialKnowledgeBaseId,
}: {
	initialKnowledgeBaseId: string | null;
}) {
	const navigate = useNavigate();
	const providers = useProviders();
	const { selections } = useProviderSelections();
	const startGeneration = useStartDatasetGeneration();
	const [knowledgeBaseId, setKnowledgeBaseId] = useState(
		initialKnowledgeBaseId,
	);
	const [chosenLanguageModel, setChosenLanguageModel] = useState<
		ProviderSelection | null | undefined
	>(SAVED_DEFAULT);
	const [caseCount, setCaseCount] = useState<number>(DEFAULT_GENERATION_SIZE);
	const [name, setName] = useState("");
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const languageModel =
		chosenLanguageModel === SAVED_DEFAULT
			? (selections.llm ?? null)
			: chosenLanguageModel;
	const isStarting = startGeneration.isPending;

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!knowledgeBaseId) {
			setFailureMessage("Pick the knowledge base to write questions about.");
			return;
		}
		const hasModel = Boolean(languageModel?.model.trim());
		if (languageModel && !hasModel) {
			setFailureMessage("Pick a model, or go back to the server default.");
			return;
		}
		setFailureMessage(null);
		try {
			const submission = await startGeneration.mutateAsync({
				knowledge_base_id: knowledgeBaseId,
				case_count: caseCount,
				name: name.trim() || null,
				language_model: languageModel,
			});
			await navigate({
				to: "/datasets/generate",
				search: { generationId: submission.generation_id },
				replace: true,
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not start the generation."));
		}
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="dataset-generation-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<h2 className="panel-title" id="dataset-generation-title">
						<Sparkles className="title-icon" aria-hidden="true" />
						What should the agent write about?
					</h2>
				}
				actions={
					<Button
						type="submit"
						variant="primary"
						disabled={isStarting}
						aria-busy={isStarting || undefined}
					>
						<Sparkles size={14} aria-hidden="true" />
						{isStarting ? "Starting" : "Generate dataset"}
					</Button>
				}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<p className="hint">
				The agent reads the knowledge base, plans a mix of question types that
				tell RAG architectures apart, writes the cases, and keeps only the ones
				whose quotes it can find in the cited concepts.
			</p>
			<fieldset className="field">
				<legend className="field-label">
					<Layers className="field-label-icon" aria-hidden="true" />
					Knowledge base
				</legend>
				<KnowledgeBaseSelect
					id="generation-knowledge-base"
					value={knowledgeBaseId}
					disabled={isStarting}
					onChange={setKnowledgeBaseId}
				/>
			</fieldset>
			<LanguageModelPicker
				providers={providers}
				selection={languageModel}
				onSelectionChange={setChosenLanguageModel}
			/>
			<fieldset className="field">
				<legend className="field-label">
					<Hash className="field-label-icon" aria-hidden="true" />
					Cases
				</legend>
				<div className="segmented">
					{GENERATION_SIZES.map((size) => (
						<label key={size}>
							<input
								type="radio"
								name="generation_size"
								value={size}
								checked={caseCount === size}
								disabled={isStarting}
								onChange={() => setCaseCount(size)}
							/>
							{size}
						</label>
					))}
				</div>
			</fieldset>
			<div className="field">
				<Label htmlFor="generation-name" icon={Tag}>
					Name
				</Label>
				<Input
					id="generation-name"
					value={name}
					maxLength={DATASET_NAME_MAXIMUM_LENGTH}
					placeholder="Defaults to the knowledge base and today's date"
					disabled={isStarting}
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
		</form>
	);
}

export function DatasetGenerationPage({
	generationId,
	knowledgeBaseId,
}: DatasetGenerationPageProps) {
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="generate-dataset-title">
				<BackLink to="/datasets" label="Datasets" />
				<PageHeader
					icon={Sparkles}
					title="Generate a dataset"
					titleId="generate-dataset-title"
					description="An agent writes test cases from one knowledge base, using the language model you pick."
				/>
			</section>
			{generationId ? (
				<GenerationProgress generationId={generationId} />
			) : (
				<GenerationForm initialKnowledgeBaseId={knowledgeBaseId ?? null} />
			)}
		</div>
	);
}
