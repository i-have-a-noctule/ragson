import ReactMarkdown, {
	type Components,
	defaultUrlTransform,
} from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn } from "@/shared/lib/cn";

const BLOCK_ELEMENTS = [
	"p",
	"ul",
	"ol",
	"li",
	"h1",
	"h2",
	"h3",
	"h4",
	"h5",
	"h6",
	"table",
	"thead",
	"tbody",
	"tr",
	"th",
	"td",
	"pre",
	"blockquote",
	"hr",
];
// A model or a document never makes the console fetch a remote image.
const BLOCKED_ELEMENTS = ["img"];
// A feature that draws its own links (the source chips of an answer) names its protocol here.
const KEPT_PROTOCOLS = ["citation:"];

const keepKnownLinks = (url: string) =>
	KEPT_PROTOCOLS.some((protocol) => url.startsWith(protocol))
		? url
		: defaultUrlTransform(url);

interface MarkdownProps {
	text: string;
	/** Unwraps every block, for a line that must keep its clamp (a quota reason). */
	isInline?: boolean;
	components?: Components;
	className?: string;
}

/** GitHub Markdown written by a model, rendered as text: raw HTML is never rendered. */
export function Markdown({
	text,
	isInline = false,
	components,
	className,
}: MarkdownProps) {
	const Wrapper = isInline ? "span" : "div";
	return (
		<Wrapper
			className={cn("markdown", isInline && "markdown-inline", className)}
		>
			<ReactMarkdown
				remarkPlugins={[remarkGfm]}
				skipHtml
				urlTransform={keepKnownLinks}
				disallowedElements={
					isInline ? [...BLOCK_ELEMENTS, ...BLOCKED_ELEMENTS] : BLOCKED_ELEMENTS
				}
				unwrapDisallowed
				components={components}
			>
				{text}
			</ReactMarkdown>
		</Wrapper>
	);
}
