import { Fragment } from "react";

import { answerSegments } from "../model/answer-text";

const EMPTY_ANSWER = "The model returned an empty answer.";

export function AnswerText({
	answer,
	className = "answer-text",
}: {
	answer: string;
	className?: string;
}) {
	const trimmedAnswer = answer.trim();
	if (!trimmedAnswer) {
		return (
			<div className={className}>
				<span className="muted">{EMPTY_ANSWER}</span>
			</div>
		);
	}
	return (
		<div className={className}>
			{answerSegments(trimmedAnswer).map((segment) => {
				const content = segment.pieces.map((piece) =>
					piece.isCitation ? (
						<span key={piece.key} className="citation">
							{piece.text}
						</span>
					) : (
						<Fragment key={piece.key}>{piece.text}</Fragment>
					),
				);
				return segment.isBold ? (
					<strong key={segment.key}>{content}</strong>
				) : (
					<Fragment key={segment.key}>{content}</Fragment>
				);
			})}
		</div>
	);
}
