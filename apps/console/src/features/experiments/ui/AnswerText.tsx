import type { Components } from "react-markdown";
import { DocumentIcon, ExternalLinkIcon } from "@/shared/ui/icons";

import { Markdown } from "@/shared/ui/Markdown";
import { citationPathOf, withCitationLinks } from "../model/answer-markdown";

const ANSWER_COMPONENTS: Components = {
	a: ({ href, children }) => {
		const citationPath = citationPathOf(href);
		if (citationPath)
			return (
				<span className="answer-citation" title={citationPath}>
					<DocumentIcon size={12} aria-hidden="true" />
					{citationPath.split("/").at(-1)}
				</span>
			);
		return (
			<a href={href} target="_blank" rel="noreferrer">
				{children}
				<ExternalLinkIcon size={12} aria-hidden="true" />
			</a>
		);
	},
};

/** An answer or a passage as the reader sees it: formatted Markdown with source chips. */
export function AnswerText({ text }: { text: string }) {
	return (
		<Markdown
			className="inspector-answer"
			text={withCitationLinks(text)}
			components={ANSWER_COMPONENTS}
		/>
	);
}
