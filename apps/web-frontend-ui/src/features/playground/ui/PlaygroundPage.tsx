import { Link } from "@tanstack/react-router";
import {
	type KeyboardEvent,
	type SyntheticEvent,
	useRef,
	useState,
} from "react";

import { indexDescriptionsFor } from "@/features/knowledge-bases";
import { useProviderSelections } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { scrollBehavior } from "@/shared/lib/motion";
import { primaryModifierLabel } from "@/shared/lib/platform";
import { Alert } from "@/shared/ui/Alert";
import { useSubmitBatch } from "../api/batch-mutations";
import { useLiveRun } from "../api/batch-queries";
import { readBatchRequest } from "../model/batch-requests";
import { describeRunButton } from "../model/run-descriptions";
import { SAMPLE_QUESTIONS } from "../model/sample-questions";
import { RunPanel } from "./RunPanel";
import { usePlaygroundChoices } from "./usePlaygroundChoices";

function HatWord() {
	return (
		<span className="hat-word">
			<span className="hat-letter">
				o
				<img
					className="hat"
					src="/ragson-mark.png"
					alt=""
					width="256"
					height="158"
				/>
			</span>
			pen
		</span>
	);
}

export function PlaygroundPage() {
	const { search, catalog, choices, strategyParameters, updateSearch } =
		usePlaygroundChoices();
	const { selections: providerSelections } = useProviderSelections();
	const run = useLiveRun(search.run);
	const submitBatch = useSubmitBatch();
	const [question, setQuestion] = useState(
		() => search.question ?? run?.view.query ?? "",
	);
	const [composerError, setComposerError] = useState<string | null>(null);
	const [isQuestionMissing, setIsQuestionMissing] = useState(false);
	const questionInput = useRef<HTMLTextAreaElement>(null);
	const isRunning =
		submitBatch.isPending || (run !== null && run.finishedAtMs === null);
	const shortcutKey = primaryModifierLabel(navigator.userAgent);

	const startRun = async () => {
		const draft = readBatchRequest(
			{
				query: question,
				strategies: choices.selectedStrategies,
				knowledgeBaseIds: choices.selectedKnowledgeBaseIds,
				indexIds: choices.selectedIndexIds,
				providers: providerSelections,
				unavailableStrategies: strategyParameters.unavailableStrategies,
			},
			strategyParameters.parameterOverridesFor,
		);
		if (!draft.ok) {
			setComposerError(draft.message);
			return;
		}
		setComposerError(null);
		try {
			const submission = await submitBatch.mutateAsync({
				batch: draft.batch,
				indexDescriptions: indexDescriptionsFor(
					catalog,
					draft.batch.knowledge_base_ids,
				),
			});
			await updateSearch({ run: submission.job_id, question: undefined });
		} catch (error) {
			setComposerError(messageOf(error, "The comparison could not start."));
		}
	};

	const submit = (event?: SyntheticEvent) => {
		event?.preventDefault();
		if (isRunning) return;
		const hasQuestion = question.trim() !== "";
		setIsQuestionMissing(!hasQuestion);
		if (!hasQuestion) questionInput.current?.focus();
		void startRun();
	};

	const submitOnShortcut = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		const isSubmitShortcut =
			event.key === "Enter" && (event.metaKey || event.ctrlKey);
		if (!isSubmitShortcut) return;
		event.preventDefault();
		submit();
	};

	const chooseSample = (sampleQuestion: string) => {
		setQuestion(sampleQuestion);
		setIsQuestionMissing(false);
		questionInput.current?.focus();
	};

	const startNewQuestion = () => {
		setQuestion("");
		setComposerError(null);
		void updateSearch({ run: undefined, question: undefined });
		window.scrollTo({ top: 0, behavior: scrollBehavior() });
		window.requestAnimationFrame(() =>
			questionInput.current?.focus({ preventScroll: true }),
		);
	};

	return (
		<div className="workspace-section">
			{!run && (
				<section className="intro" aria-labelledby="intro-title">
					<h1 className="display" id="intro-title">
						Ask once, <HatWord /> every pipeline
					</h1>
					<p className="subhead">
						Each architecture answers the same question. Then look inside: which
						passages it found, how it scored them, which ones it sent to the
						model, and what came back.
					</p>
				</section>
			)}

			<form className="composer" noValidate onSubmit={submit}>
				<label className="eyebrow" htmlFor="question">
					Question
				</label>
				<textarea
					ref={questionInput}
					id="question"
					name="question"
					className="question-input"
					rows={2}
					required
					aria-describedby="question-hint"
					aria-invalid={isQuestionMissing || undefined}
					placeholder="What is hybrid search, and when does it beat plain vector search?"
					value={question}
					onChange={(event) => {
						setQuestion(event.target.value);
						setIsQuestionMissing(false);
					}}
					onKeyDown={submitOnShortcut}
				/>
				<div className="composer-footer">
					<p className="hint" id="question-hint">
						<kbd>{shortcutKey}</kbd> + <kbd>Enter</kbd> runs it
					</p>
					<button
						type="submit"
						className="btn btn-primary"
						disabled={isRunning}
						aria-busy={isRunning}
					>
						{describeRunButton(isRunning, choices.runCount)}
					</button>
				</div>
				{composerError && (
					<div id="composer-error">
						<Alert announces={false}>{composerError}</Alert>
					</div>
				)}
			</form>

			<section className="results" aria-labelledby="results-title">
				<h2 className="sr-only" id="results-title">
					Results
				</h2>
				{run ? (
					<RunPanel
						key={run.jobId}
						run={run}
						actions={
							<>
								<button
									type="button"
									className="btn btn-link"
									onClick={startNewQuestion}
								>
									Ask another question
								</button>
								<Link className="btn btn-quiet" to="/history">
									See execution history
								</Link>
							</>
						}
					/>
				) : (
					<div className="sample-questions">
						<p className="eyebrow" id="sample-questions-title">
							Try a question about Noctule Corp, easiest first
						</p>
						<ol
							className="sample-question-list"
							aria-labelledby="sample-questions-title"
						>
							{SAMPLE_QUESTIONS.map((sample) => (
								<li key={sample.question}>
									<button
										type="button"
										className="sample-question"
										onClick={() => chooseSample(sample.question)}
									>
										<span className="tag">{sample.category}</span>
										<span className="sample-question-text">
											{sample.question}
										</span>
									</button>
								</li>
							))}
						</ol>
					</div>
				)}
			</section>
		</div>
	);
}
