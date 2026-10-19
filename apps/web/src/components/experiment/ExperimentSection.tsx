import { type SyntheticEvent, type KeyboardEvent, type RefObject, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import type { Run } from '@/lib/run/schemas';
import { SAMPLE_QUESTIONS } from '@/lib/sampleQuestions';
import { RunPanel } from './RunPanel';

const MAC_PLATFORM_PATTERN = /Mac|iPhone|iPad/;

interface ExperimentSectionProps {
	question: string;
	questionInput: RefObject<HTMLTextAreaElement | null>;
	run: Run | null;
	isRunning: boolean;
	runCount: number;
	composerError: string | null;
	onQuestionChange: (question: string) => void;
	onSubmit: () => void;
	onNewQuestion: () => void;
	onShowHistory: () => void;
}

function runButtonLabel(isRunning: boolean, runCount: number): string {
	if (isRunning) return 'Running';
	return runCount === 1 ? 'Run 1 pipeline' : `Run ${runCount} pipelines`;
}

function HatWord() {
	return (
		<span className="hat-word">
			<span className="hat-letter">
				o<img className="hat" src="/ragson-mark.png" alt="" width="256" height="158" />
			</span>
			pen
		</span>
	);
}

export function ExperimentSection({
	question,
	questionInput,
	run,
	isRunning,
	runCount,
	composerError,
	onQuestionChange,
	onSubmit,
	onNewQuestion,
	onShowHistory,
}: ExperimentSectionProps) {
	const [isQuestionMissing, setIsQuestionMissing] = useState(false);
	const shortcutKey = MAC_PLATFORM_PATTERN.test(navigator.userAgent) ? '⌘' : 'Ctrl';

	const submit = (event?: SyntheticEvent) => {
		event?.preventDefault();
		if (isRunning) return;
		const hasQuestion = question.trim() !== '';
		setIsQuestionMissing(!hasQuestion);
		if (!hasQuestion) questionInput.current?.focus();
		onSubmit();
	};

	const submitOnShortcut = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		const isSubmitShortcut = event.key === 'Enter' && (event.metaKey || event.ctrlKey);
		if (!isSubmitShortcut) return;
		event.preventDefault();
		submit();
	};

	const chooseSample = (sampleQuestion: string) => {
		onQuestionChange(sampleQuestion);
		setIsQuestionMissing(false);
		questionInput.current?.focus();
	};

	return (
		<div className="workspace-section">
			{!run && (
				<section className="intro" aria-labelledby="intro-title">
					<h1 className="display" id="intro-title">
						Ask once, <HatWord /> every pipeline
					</h1>
					<p className="subhead">
						Each architecture answers the same question. Then look inside: which passages it found, how it scored them,
						which ones it sent to the model, and what came back.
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
						onQuestionChange(event.target.value);
						setIsQuestionMissing(false);
					}}
					onKeyDown={submitOnShortcut}
				/>
				<div className="composer-footer">
					<p className="hint" id="question-hint">
						<kbd>{shortcutKey}</kbd> + <kbd>Enter</kbd> runs it
					</p>
					<button type="submit" className="btn btn-primary" disabled={isRunning} aria-busy={isRunning}>
						{runButtonLabel(isRunning, runCount)}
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
					<RunPanel key={run.jobId} run={run} onNewQuestion={onNewQuestion} onShowHistory={onShowHistory} />
				) : (
					<div className="sample-questions">
						<p className="eyebrow" id="sample-questions-title">
							Try a question about Noctule Corp, easiest first
						</p>
						<ol className="sample-question-list" aria-labelledby="sample-questions-title">
							{SAMPLE_QUESTIONS.map((sample) => (
								<li key={sample.question}>
									<button type="button" className="sample-question" onClick={() => chooseSample(sample.question)}>
										<span className="tag">{sample.category}</span>
										<span className="sample-question-text">{sample.question}</span>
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
