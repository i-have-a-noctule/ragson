import {
	type ClipboardEvent,
	type KeyboardEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Button } from "@/shared/ui/button";
import {
	ChevronDownIcon,
	type IconComponent,
	PlusIcon,
} from "@/shared/ui/icons";
import {
	type PromptSyntax,
	type PromptVariable,
	promptSegments,
	variableChoices,
	variableExample,
	variableLabel,
	variableToken,
} from "../model/prompt-variables";
import {
	drawPrompt,
	placeCaret,
	promptOf,
	selectedRange,
	type TextRange,
} from "./prompt-dom";

interface PromptEditorProps {
	id: string;
	label: string;
	icon: IconComponent;
	value: string;
	syntax: PromptSyntax;
	/** The variables that this text can name; the bar under the text inserts them. */
	variables: readonly PromptVariable[];
	/** Every variable name of the server, so a name that this text can not use still shows as one. */
	variableNames: readonly string[];
	placeholder: string;
	hint?: string;
	error?: string;
	onChange: (value: string) => void;
}

/** A prompt text where each variable is one solid chip, with the bar that inserts them. */
export function PromptEditor({
	id,
	label,
	icon: Icon,
	value,
	syntax,
	variables,
	variableNames,
	placeholder,
	hint,
	error,
	onChange,
}: PromptEditorProps) {
	const editorRef = useRef<HTMLDivElement>(null);
	const drawnValue = useRef<string | null>(null);
	// A click on the bar takes the focus, so the editor remembers where the caret was.
	const lastRange = useRef<TextRange | null>(null);

	const draw = (text: string) => {
		if (!editorRef.current) return;
		drawPrompt(editorRef.current, promptSegments(text, syntax, variableNames));
		drawnValue.current = text;
	};

	// React never owns the text inside the editor: it draws again only when the value comes from outside.
	useLayoutEffect(() => {
		if (drawnValue.current !== value) draw(value);
	});

	const rememberCaret = () => {
		if (editorRef.current)
			lastRange.current = selectedRange(editorRef.current) ?? lastRange.current;
	};

	const write = (text: string, caret: number) => {
		const editor = editorRef.current;
		if (!editor) return;
		draw(text);
		editor.focus({ preventScroll: true });
		placeCaret(editor, caret);
		lastRange.current = { start: caret, end: caret };
		onChange(text);
	};

	const replaceSelection = (insertion: string) => {
		const { start, end } = lastRange.current ?? {
			start: value.length,
			end: value.length,
		};
		write(
			value.slice(0, start) + insertion + value.slice(end),
			start + insertion.length,
		);
	};

	const insertVariable = (name: string) => {
		const start = lastRange.current?.start ?? value.length;
		const needsSpace = start > 0 && !/\s$/.test(value.slice(0, start));
		replaceSelection(`${needsSpace ? " " : ""}${variableToken(name, syntax)}`);
	};

	const readInput = () => {
		const editor = editorRef.current;
		if (!editor) return;
		const text = promptOf(editor);
		const range = selectedRange(editor);
		lastRange.current = range;
		// A variable that the user typed or pasted by hand becomes a chip as soon as it is complete.
		const drawnChips = editor.querySelectorAll("[data-raw]").length;
		const chips = promptSegments(text, syntax, variableNames).filter(
			(segment) => segment.kind === "variable",
		).length;
		if (chips > drawnChips) {
			write(text, range?.end ?? text.length);
			return;
		}
		drawnValue.current = text;
		onChange(text);
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
		event.preventDefault();
		rememberCaret();
		replaceSelection("\n");
	};

	const onPaste = (event: ClipboardEvent) => {
		event.preventDefault();
		rememberCaret();
		replaceSelection(
			event.clipboardData.getData("text/plain").replaceAll("\r\n", "\n"),
		);
	};

	/** Copies the variables as their raw text, so a paste in another prompt keeps them. */
	const onCopy = (event: ClipboardEvent) => {
		rememberCaret();
		const range = lastRange.current;
		if (!range || range.start === range.end) return;
		event.preventDefault();
		event.clipboardData.setData(
			"text/plain",
			value.slice(range.start, range.end),
		);
		if (event.type === "cut") replaceSelection("");
	};

	const describedBy = [hint && `${id}-hint`, error && `${id}-error`]
		.filter(Boolean)
		.join(" ");

	return (
		<div className="field prompt-editor-field">
			{/* A label element names only native fields; this one names the editor through aria-labelledby. */}
			<span className="field-label" id={`${id}-label`}>
				<Icon className="field-label-icon" size={14} aria-hidden="true" />
				{label}
			</span>
			<div className="prompt-editor" data-invalid={error ? "" : undefined}>
				{/* biome-ignore lint/a11y/useSemanticElements: a textarea can not hold the variable chips. */}
				<div
					id={id}
					ref={editorRef}
					className="prompt-editor-text"
					contentEditable
					suppressContentEditableWarning
					role="textbox"
					tabIndex={0}
					aria-multiline="true"
					aria-labelledby={`${id}-label`}
					aria-describedby={describedBy || undefined}
					aria-invalid={error ? true : undefined}
					data-placeholder={value === "" ? placeholder : undefined}
					onInput={readInput}
					onKeyDown={onKeyDown}
					onKeyUp={rememberCaret}
					onMouseUp={rememberCaret}
					onBlur={rememberCaret}
					onPaste={onPaste}
					onCopy={onCopy}
					onCut={onCopy}
				/>
				<VariableBar variables={variables} onInsert={insertVariable} />
			</div>
			{hint && (
				<p className="hint" id={`${id}-hint`}>
					{hint}
				</p>
			)}
			{error && (
				<p className="field-error" id={`${id}-error`} role="alert">
					{error}
				</p>
			)}
		</div>
	);
}

function VariableBar({
	variables,
	onInsert,
}: {
	variables: readonly PromptVariable[];
	onInsert: (name: string) => void;
}) {
	const [showsRare, setShowsRare] = useState(false);
	const { main, rare } = variableChoices(variables);
	const shown = showsRare ? [...main, ...rare] : main;
	return (
		<fieldset className="prompt-variable-bar">
			<legend className="sr-only">Insert a variable</legend>
			<span className="prompt-variable-bar-title" aria-hidden="true">
				Insert variable
			</span>
			{shown.map(({ name, description }) => (
				<button
					key={name}
					type="button"
					className="prompt-variable prompt-variable-insert"
					title={`${description} Example: ${variableExample(name)}`}
					onClick={() => onInsert(name)}
				>
					<PlusIcon size={12} aria-hidden="true" />
					{variableLabel(name)}
				</button>
			))}
			{rare.length > 0 && !showsRare && (
				<Button type="button" variant="text" onClick={() => setShowsRare(true)}>
					<ChevronDownIcon size={14} aria-hidden="true" />
					{`${rare.length} more`}
				</Button>
			)}
		</fieldset>
	);
}
