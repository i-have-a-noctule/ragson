import { FileText } from "lucide-react";
import { Fragment } from "react";
import {
	type AnswerBlock,
	answerBlocks,
	type InlineSegment,
} from "../model/answer-markdown";

/** Each segment keyed by where its text starts in the line, so a repeated word keeps its own key. */
function Segments({ segments }: { segments: readonly InlineSegment[] }) {
	let offset = 0;
	return segments.map((segment) => {
		const key = `${segment.kind}@${offset}`;
		offset += segment.text.length;
		if (segment.kind === "bold")
			return <strong key={key}>{segment.text}</strong>;
		if (segment.kind === "citation")
			return (
				<span key={key} className="answer-citation" title={segment.text}>
					<FileText size={12} aria-hidden="true" />
					{segment.text.split("/").at(-1)}
				</span>
			);
		return <Fragment key={key}>{segment.text}</Fragment>;
	});
}

const textOf = (segments: readonly InlineSegment[]) =>
	segments.map((segment) => segment.text).join("");

const blockText = (block: AnswerBlock) =>
	block.kind === "paragraph"
		? textOf(block.segments)
		: block.items.map(textOf).join("\n");

/** An answer as the reader sees it: paragraphs, lists, bold text and source chips, never raw Markdown. */
export function AnswerText({ text }: { text: string }) {
	return (
		<div className="inspector-answer answer-text">
			{answerBlocks(text).map((block) => {
				const key = `${block.kind}:${blockText(block)}`;
				if (block.kind === "paragraph")
					return (
						<p key={key}>
							<Segments segments={block.segments} />
						</p>
					);
				const List = block.ordered ? "ol" : "ul";
				return (
					<List key={key}>
						{block.items.map((item) => (
							<li key={textOf(item)}>
								<Segments segments={item} />
							</li>
						))}
					</List>
				);
			})}
		</div>
	);
}
