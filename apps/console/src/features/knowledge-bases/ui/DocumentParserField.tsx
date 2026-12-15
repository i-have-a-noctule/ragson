import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { PROVIDER_LOGOS, type ProviderType } from "@/features/providers";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import {
	ArrowRightIcon,
	CoinsIcon,
	CpuIcon,
	DocumentIcon,
	EyeIcon,
	InfoIcon,
	TextSearchIcon,
} from "@/shared/ui/icons";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	describeParserWork,
	type PageCounts,
	parserChoiceOf,
} from "../model/document-parser";
import type {
	DocumentParserInfo,
	DocumentParserName,
	IndexOptions,
} from "../model/index-options";

const PARSER_PROVIDERS: Partial<Record<DocumentParserName, ProviderType>> = {
	docling: "docling",
	mistral_ocr: "mistral",
	llamaparse: "llamaparse",
	azure_document_intelligence: "azure_document_intelligence",
};

function ParserMark({ parser }: { parser: DocumentParserName }) {
	const provider = PARSER_PROVIDERS[parser];
	if (provider) return <BrandLogo logo={PROVIDER_LOGOS[provider]} />;
	return parser === "vision" ? (
		<EyeIcon size={16} aria-hidden="true" />
	) : (
		<TextSearchIcon size={16} aria-hidden="true" />
	);
}

type ParserChoice = Pick<IndexOptions, "parser" | "parser_model">;

interface DocumentParserFieldProps {
	parsers: readonly DocumentParserInfo[];
	value: ParserChoice;
	pageCounts: PageCounts;
	/** The row of no parser of its own; a new knowledge base has none to offer. */
	inherited: { label: string; description: string };
	/** The rows left out because the inherited one means the same. */
	hiddenParser?: DocumentParserName;
	disabled?: boolean;
	onChange: (choice: ParserChoice) => void;
}

/** Who reads the files. A parser that is not connected is off and says where to connect it. */
export function DocumentParserField({
	parsers,
	value,
	pageCounts,
	inherited,
	hiddenParser,
	disabled = false,
	onChange,
}: DocumentParserFieldProps) {
	const groupName = useId();
	const shownParsers = parsers.filter(
		(parser) => parser.parser !== hiddenParser,
	);
	return (
		<fieldset className="form-step" disabled={disabled}>
			<legend className="form-step-title">Document parser</legend>
			<div className="parser-rows">
				<ParserRow
					groupName={groupName}
					rowValue="inherited"
					checked={!value.parser}
					mark={<DocumentIcon size={16} aria-hidden="true" />}
					label={inherited.label}
					description={inherited.description}
					work="Free"
					onChoose={() => onChange(parserChoiceOf(null))}
				/>
				{shownParsers.map((parser) => (
					<ParserRow
						key={parser.parser}
						groupName={groupName}
						rowValue={parser.parser}
						checked={value.parser === parser.parser}
						mark={<ParserMark parser={parser.parser} />}
						label={parser.label}
						description={parser.description}
						work={describeParserWork(parser, pageCounts[parser.parser])}
						isPaid={parser.is_paid}
						unavailableReason={parser.unavailable_reason}
						onChoose={() => onChange(parserChoiceOf(parser))}
					>
						{value.parser === parser.parser && parser.models.length > 1 && (
							<ParserModelSelect
								parser={parser}
								model={value.parser_model ?? parser.models[0]}
								onChange={(parser_model) =>
									onChange({ parser: parser.parser, parser_model })
								}
							/>
						)}
					</ParserRow>
				))}
			</div>
		</fieldset>
	);
}

interface ParserRowProps {
	groupName: string;
	rowValue: string;
	checked: boolean;
	mark: React.ReactNode;
	label: string;
	description: string;
	work: string;
	isPaid?: boolean;
	unavailableReason?: string | null;
	onChoose: () => void;
	children?: React.ReactNode;
}

function ParserRow({
	groupName,
	rowValue,
	checked,
	mark,
	label,
	description,
	work,
	isPaid = false,
	unavailableReason = null,
	onChoose,
	children,
}: ParserRowProps) {
	return (
		<div className="parser-row" data-selected={checked || undefined}>
			<label className="parser-row-choice">
				<input
					type="radio"
					name={groupName}
					value={rowValue}
					checked={checked}
					disabled={unavailableReason !== null}
					onChange={onChoose}
				/>
				<span className="parser-row-mark">{mark}</span>
				<span className="parser-row-text">
					<span className="parser-row-name">{label}</span>
					<span className="parser-row-description">{description}</span>
				</span>
			</label>
			{unavailableReason === null ? (
				<span className="parser-row-work" data-paid={isPaid || undefined}>
					{isPaid && <CoinsIcon size={14} aria-hidden="true" />}
					{work}
				</span>
			) : (
				<span className="parser-row-work">
					<InfoIcon size={14} aria-hidden="true" />
					{unavailableReason}
					<Link to="/providers">
						Models
						<ArrowRightIcon size={12} aria-hidden="true" />
					</Link>
				</span>
			)}
			{children}
		</div>
	);
}

function ParserModelSelect({
	parser,
	model,
	onChange,
}: {
	parser: DocumentParserInfo;
	model: string;
	onChange: (model: string) => void;
}) {
	const fieldId = useId();
	return (
		<div className="field parser-row-model">
			<Label htmlFor={fieldId} icon={CpuIcon}>
				{parser.parser === "docling" ? "OCR engine" : "Tier"}
			</Label>
			<Select value={model} onValueChange={onChange}>
				<SelectTrigger id={fieldId}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{parser.models.map((option) => (
						<SelectItem key={option} value={option}>
							{option}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}

/** The explorer shows the other parse until the chosen parser has read the open file. */
export function UnreadDocumentNotice({ parserLabel }: { parserLabel: string }) {
	return (
		<Alert tone="notice">
			{`${parserLabel} has not read this file yet, so these chunks come from the parse of the knowledge base. The build reads it first.`}
		</Alert>
	);
}
