# Markdown answers (CER-107)

| | |
|---|---|
| **What changes** | AI text in the console shows as formatted Markdown: headings, bold, lists, tables, code and source chips. |
| **Who notices** | The user who reads answers, passages, test cases and knowledge base files. |
| **Files** | 3 new · ~11 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** The Compare drawer uses a small parser that knows only paragraphs, flat lists, bold text and citations. CRLF text, headings, tables and nested lists show raw. Passages, case cells, file summaries and plan text show raw Markdown everywhere.

**Proposed.** One shared `Markdown` component renders GitHub Markdown with no raw HTML. The experiments feature adds the citation chips through a link renderer. Six places use it.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/package.json` | `EDIT` | `+2 −0` | `react-markdown` and `remark-gfm` through `pnpm --filter web-frontend-ui add`. |
| `apps/web-frontend-ui/src/shared/ui/Markdown.tsx` | `NEW` | `+34` | `Markdown({ text, isInline, components })`. |
| `apps/web-frontend-ui/src/shared/styles/markdown.css` | `NEW` | `~+70` | `.markdown` prose rules from the tokens. |
| `apps/web-frontend-ui/src/shared/styles/global.css` | `EDIT` | `~+1` | Imports `markdown.css` after `base.css`. |
| `apps/web-frontend-ui/src/features/experiments/model/answer-markdown.ts` | `EDIT` | `~+20 −55` | Replaces the parser with `withCitationLinks(text)` and `citationPathOf(href)`. |
| `apps/web-frontend-ui/src/features/experiments/model/answer-markdown.test.ts` | `EDIT` | `~+30 −30` | Tests the citation link rewrite. |
| `apps/web-frontend-ui/src/features/experiments/ui/AnswerText.tsx` | `EDIT` | `+24 −52` | Renders `Markdown` with a citation chip for `citation:` links. |
| `apps/web-frontend-ui/src/features/experiments/ui/CompareAnswersDrawer.tsx` | `EDIT` | `~+2 −1` | The passage text uses `AnswerText`. |
| `apps/web-frontend-ui/src/features/testsets/ui/CaseGrid.tsx` | `EDIT` | `~+15 −5` | The read state of a case cell renders `Markdown`. |
| `apps/web-frontend-ui/src/features/testsets/ui/TestsetGenerationBlock.tsx`, `TestPlanTable.tsx` | `EDIT` | `~+4 −2` | The plan summary and each quota reason render `Markdown` (the reason inline). |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/BundleBrowser.tsx` | `EDIT` | `~+4 −2` | The asset summary and the parsed preview render `Markdown`. |
| `apps/web-frontend-ui/src/shared/styles/sections/*.css` | `EDIT` | `~+6 −8` | Removes `pre-wrap` from the converted classes. |
| `apps/web-frontend-ui/project-architecture.md` | `EDIT` | `~+2 −1` | Names `Markdown` in `shared/ui` and corrects the Compare drawer sentence. |

## What the user sees

```text
BEFORE                                           AFTER
1. Simple  ✓ Correct                    69%      Simple  ✓ Correct                         69%
**Paid parental leave** — Primary                Paid parental leave — Primary caregivers
caregivers get **16 weeks** ...                  get 16 weeks ...  [▤ 14-parental-leave-policy.md.md]
[parental-vacation/14-parental-...md.md]
- Eligibility after 3 months ...                 • Eligibility after 3 months ...
literal asterisks, dashes, paths                 bold, bullets, a source chip with the full path as tooltip
```

## Steps

### Unit 1 — `feat(web): render ai answers as markdown (CER-107)`

- [ ] **1. Add the libraries.** Run `pnpm --filter web-frontend-ui add react-markdown remark-gfm`.
    - *Done when* `pnpm --filter web-frontend-ui build` passes.
- [ ] **2. Add the shared component.** Add `Markdown` with `remarkPlugins={[remarkGfm]}`, `skipHtml`, a `urlTransform` that keeps `citation:` links, and `isInline`, which unwraps every block element.
    - *Done when* `**a**`, a table and a nested list render as `strong`, `table` and nested `ul`, and `<script>` renders as nothing.
- [ ] **3. Style the prose.** Add `.markdown` rules: the old `.answer-text` spacing, headings at 14 to 16 px, code in `--font-code` on `--surface-nested`, tables with hairline rows, links in `--accent-brand`.
    - *Done when* a heading in an answer is never larger than the drawer title.
- [ ] **4. Rewrite citations as links.** Replace `answerBlocks` with `withCitationLinks(text)`, which turns `[path.ext]` into `[path.ext](citation:path.ext)`, except inside code. Keep the old pattern (any extension).
    - *Done when* the test of the screenshot text gives two citation links and `[note]` stays text.
- [ ] **5. Render answers through it.** Make `AnswerText` render `Markdown` with an `a` renderer: a `citation:` link becomes the `answer-citation` chip, any other link opens with `ExternalLink` and `rel="noreferrer"`.
    - *Done when* the Compare drawer shows bold text and a chip with the full path as tooltip.

> [!WARNING]
> Normalize `\r\n` to `\n` before you rewrite citations. A CRLF answer broke the old parser, and the citation regex must see the same line ends.

> [!DECISION]
> The citation rewrite stays in `features/experiments`. It is a rule of the answer contract, not of Markdown. `shared/ui/Markdown` takes the `components` prop and knows no citations.

### Unit 2 — `feat(web): render passages, cases, files and plans as markdown (CER-107)`

- [ ] **6. Passages.** In `CompareAnswersDrawer`, render `passage.text` with `AnswerText`.
    - *Done when* a passage with a table shows a table.
- [ ] **7. Test set cases.** In `CaseCell`, render `Markdown` in the read state. Keep the `Textarea` in the edit state.
    - *Done when* a click on a cell still opens the editor, and Enter on the focused cell does too.
- [ ] **8. Test set plan.** Render the plan summary with `Markdown` and each quota reason with `Markdown isInline`.
    - *Done when* the reason keeps its 2-line clamp.
- [ ] **9. Knowledge base files.** In `AssetContent`, render the asset summary and the parsed preview with `Markdown`.
    - *Done when* a parsed PDF preview shows its headings and tables formatted.
- [ ] **10. Update the architecture document.** Add `Markdown` to the `shared/ui` list and correct the Compare drawer sentence.
    - *Done when* the document names `shared/ui/Markdown`.

> [!WARNING]
> Do not put block Markdown inside the `<button class="case-cell">`. A button may hold only phrasing content. Make the read state a `div` with `role="button"`, `tabIndex={0}` and an Enter and Space handler.

> [!WARNING]
> Keep the parsed preview capped. A large file renders thousands of nodes. Keep the existing `MAX_PREVIEW_DOCUMENTS` limit and the scrolling container.

## UI checks

| Check | Answer |
|---|---|
| Earned containers | Tables and code blocks inside Markdown are data canvases with one hairline. No new frame holds another frame. |
| Button ladder | No new button. A Markdown link is a text link with `ExternalLink` last. |
| Navigation levels | No new screen, drawer or dialog. |
| Predictability | One renderer for all AI text. A citation is the same chip in answers and passages. |

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/shared/ui/Markdown.tsx` (new)

```tsx
import ReactMarkdown, { type Components, defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn } from "@/shared/lib/cn";

const BLOCK_ELEMENTS = ["p", "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "table", "pre", "blockquote"];
const KEPT_PROTOCOLS = ["citation:"];

const keepKnownLinks = (url: string) =>
	KEPT_PROTOCOLS.some((protocol) => url.startsWith(protocol)) ? url : defaultUrlTransform(url);

export function Markdown({
	text,
	isInline = false,
	components,
	className,
}: { text: string; isInline?: boolean; components?: Components; className?: string }) {
	return (
		<div className={cn("markdown", isInline && "markdown-inline", className)}>
			<ReactMarkdown
				remarkPlugins={[remarkGfm]}
				skipHtml
				urlTransform={keepKnownLinks}
				disallowedElements={isInline ? BLOCK_ELEMENTS : undefined}
				unwrapDisallowed
				components={components}
			>
				{text}
			</ReactMarkdown>
		</div>
	);
}
```

### `apps/web-frontend-ui/src/features/experiments/ui/AnswerText.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/ui/AnswerText.tsx
+++ b/apps/web-frontend-ui/src/features/experiments/ui/AnswerText.tsx
@@ -1,52 +1,24 @@
-import { FileText } from "lucide-react";
-import { Fragment } from "react";
-import {
-	type AnswerBlock,
-	answerBlocks,
-	type InlineSegment,
-} from "../model/answer-markdown";
-...
-export function AnswerText({ text }: { text: string }) {
-	return (
-		<div className="inspector-answer answer-text">
-			{answerBlocks(text).map((block) => { ... })}
-		</div>
-	);
+import { ExternalLink, FileText } from "lucide-react";
+import type { Components } from "react-markdown";
+
+import { Markdown } from "@/shared/ui/Markdown";
+import { citationPathOf, withCitationLinks } from "../model/answer-markdown";
+
+const ANSWER_COMPONENTS: Components = {
+	a: ({ href, children }) => {
+		const citationPath = citationPathOf(href);
+		if (citationPath)
+			return (
+				<span className="answer-citation" title={citationPath}>
+					<FileText size={12} aria-hidden="true" />
+					{citationPath.split("/").at(-1)}
+				</span>
+			);
+		return (
+			<a href={href} target="_blank" rel="noreferrer">
+				{children}
+				<ExternalLink size={12} aria-hidden="true" />
+			</a>
+		);
+	},
+};
+
+/** An answer as the reader sees it: formatted Markdown with source chips, never raw Markdown. */
+export function AnswerText({ text }: { text: string }) {
+	return <Markdown text={withCitationLinks(text)} components={ANSWER_COMPONENTS} />;
 }
```

### `apps/web-frontend-ui/src/features/experiments/model/answer-markdown.ts`

```ts
const CITATION_PATTERN = /\[([^\]\s][^\]]*\.[a-z0-9]+)\](?!\()/gi;
const CITATION_PROTOCOL = "citation:";

/** Turns each bracketed source path of an answer into a link the renderer draws as a chip. */
export function withCitationLinks(text: string): string {
	return text
		.replaceAll("\r\n", "\n")
		.replace(CITATION_PATTERN, (_, path: string) => `[${path}](${CITATION_PROTOCOL}${encodeURI(path)})`);
}

export function citationPathOf(href: string | undefined): string | null {
	return href?.startsWith(CITATION_PROTOCOL) ? decodeURI(href.slice(CITATION_PROTOCOL.length)) : null;
}
```

> [!NOTE]
> The regex skips text inside code only if the implementation splits on code spans and fences first. Do that split in `withCitationLinks`, and test it.

## Contracts

```ts
export function Markdown(props: {
	text: string;
	isInline?: boolean;
	components?: Components;
	className?: string;
}): JSX.Element;
```
