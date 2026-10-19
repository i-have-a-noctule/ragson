import { Fragment } from 'react';
import { CITATION_PATTERN } from '@/lib/format';

// Answers are markdown-ish; bold is the only markup models reliably use in them.
const BOLD_PATTERN = /\*\*([^*\n]+)\*\*/g;
const EMPTY_ANSWER = 'The model returned an empty answer.';

function withCitations(text: string, keyPrefix: string) {
	const pieces = text.split(new RegExp(CITATION_PATTERN.source));
	return pieces.map((piece, position) => {
		const isCitation = position % 2 === 1;
		return isCitation ? (
			<span className="citation" key={`${keyPrefix}-${position}`}>
				{piece}
			</span>
		) : (
			<Fragment key={`${keyPrefix}-${position}`}>{piece}</Fragment>
		);
	});
}

export function AnswerText({ answer, className = 'answer-text' }: { answer: string; className?: string }) {
	const trimmedAnswer = answer.trim();
	if (!trimmedAnswer) {
		return (
			<div className={className}>
				<span className="muted">{EMPTY_ANSWER}</span>
			</div>
		);
	}
	const segments = trimmedAnswer.split(new RegExp(BOLD_PATTERN.source));
	return (
		<div className={className}>
			{segments.map((segment, position) => {
				const isBold = position % 2 === 1;
				const content = withCitations(segment, String(position));
				return isBold ? <strong key={position}>{content}</strong> : <Fragment key={position}>{content}</Fragment>;
			})}
		</div>
	);
}
