import { useNavigate } from "@tanstack/react-router";
import { type SyntheticEvent, useState } from "react";
import {
	LanguageModelPicker,
	PlanUsageNotice,
	type ProviderSelection,
	useProviders,
	useRoleDefault,
} from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import {
	CheckIcon,
	DatabaseIcon,
	GaugeIcon,
	LayersIcon,
	SparklesIcon,
	TagIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StepBar } from "@/shared/ui/StepBar";
import { useStartTestsetGeneration } from "../api/testset-mutations";
import {
	DEFAULT_GENERATION_DEPTH,
	GENERATION_DEPTH_ORDER,
	GENERATION_DEPTHS,
} from "../model/generation-depths";
import { TESTSET_NAME_MAXIMUM_LENGTH } from "../model/new-testset";
import type { TestsetDepth } from "../model/testset-types";
import { GenerationImagesNotice } from "./GenerationImagesNotice";
import { GenerationProgress } from "./GenerationProgress";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";

interface TestsetGenerationPageProps {
	generationId?: string;
	knowledgeBaseId?: string;
	from?: "new";
}

function GenerationForm({
	initialKnowledgeBaseId,
	isSecondStep,
}: {
	initialKnowledgeBaseId: string | null;
	isSecondStep: boolean;
}) {
	const navigate = useNavigate();
	const providers = useProviders();
	const startGeneration = useStartTestsetGeneration();
	const [knowledgeBaseId, setKnowledgeBaseId] = useState(
		initialKnowledgeBaseId,
	);
	// No pick means the server default: the llm role default on the Models screen.
	const [languageModel, setChosenLanguageModel] =
		useState<ProviderSelection | null>(null);
	const defaultLanguageModel = useRoleDefault("llm");
	const [depth, setDepth] = useState<TestsetDepth>(DEFAULT_GENERATION_DEPTH);
	const [name, setName] = useState("");
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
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
				depth,
				name: name.trim() || null,
				language_model: languageModel,
			});
			await navigate({
				to: "/testsets/generate",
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
			aria-labelledby="testset-generation-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<div className="form-step-heading">
						{isSecondStep && (
							<span className="form-step-number">Step 2 of 2</span>
						)}
						<h2 className="panel-title" id="testset-generation-title">
							<SparklesIcon className="title-icon" aria-hidden="true" />
							What should the agent write about?
						</h2>
					</div>
				}
				actions={
					<Button
						type="submit"
						variant="primary"
						disabled={isStarting}
						aria-busy={isStarting || undefined}
					>
						<SparklesIcon size={14} aria-hidden="true" />
						{isStarting ? "Starting" : "Generate test set"}
					</Button>
				}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<p className="hint">
				The agent reads the knowledge base, plans a mix of question types that
				tell RAG architectures apart, writes the cases, and keeps only the ones
				whose quotes it can find in the cited concepts. A question about an
				image has no quote, so the model answers it a second time to check it.
			</p>
			<fieldset className="field">
				<legend className="field-label">
					<LayersIcon className="field-label-icon" aria-hidden="true" />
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
			<PlanUsageNotice selections={[languageModel ?? defaultLanguageModel]} />
			<fieldset className="field">
				<legend className="field-label">
					<GaugeIcon className="field-label-icon" aria-hidden="true" />
					Depth
				</legend>
				<div className="options">
					{GENERATION_DEPTH_ORDER.map((choice) => (
						<label key={choice} className="option">
							<input
								type="radio"
								name="generation-depth"
								value={choice}
								checked={depth === choice}
								disabled={isStarting}
								onChange={() => setDepth(choice)}
							/>
							<span className="option-box" aria-hidden="true">
								<CheckIcon />
							</span>
							<span className="option-text">
								<span className="option-title">
									{GENERATION_DEPTHS[choice].title}
								</span>
								<span className="option-meta">
									{GENERATION_DEPTHS[choice].meta}
								</span>
							</span>
						</label>
					))}
				</div>
			</fieldset>
			<GenerationImagesNotice
				knowledgeBaseId={knowledgeBaseId}
				languageModel={languageModel}
				depth={depth}
			/>
			<div className="field">
				<Label htmlFor="generation-name" icon={TagIcon}>
					Test set name
				</Label>
				<Input
					id="generation-name"
					value={name}
					maxLength={TESTSET_NAME_MAXIMUM_LENGTH}
					placeholder="Defaults to the knowledge base and today's date"
					disabled={isStarting}
					aria-describedby="generation-name-hint"
					onChange={(event) => setName(event.target.value)}
				/>
				<p className="hint" id="generation-name-hint">
					Shows on Test sets and in the test set picker of New experiment.
				</p>
			</div>
		</form>
	);
}

export function TestsetGenerationPage({
	generationId,
	knowledgeBaseId,
	from,
}: TestsetGenerationPageProps) {
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="generate-testset-title">
				{from === "new" && !generationId ? (
					<BackLink
						to="/testsets/new"
						search={{ method: "generate", knowledgeBaseId }}
						label="New test set"
					/>
				) : (
					<BackLink to="/testsets" label="Test sets" />
				)}
				<PageHeader
					icon={DatabaseIcon}
					title="Generate a test set"
					titleId="generate-testset-title"
					description="An agent writes test cases from one knowledge base, using the language model you pick."
				/>
			</section>
			{generationId ? (
				<GenerationProgress generationId={generationId} />
			) : (
				<GenerationForm
					initialKnowledgeBaseId={knowledgeBaseId ?? null}
					isSecondStep={from === "new"}
				/>
			)}
		</div>
	);
}
