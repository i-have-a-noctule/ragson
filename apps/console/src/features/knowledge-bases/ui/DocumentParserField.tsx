import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { PROVIDER_LOGOS, type ProviderType } from "@/features/providers";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import {
	ArrowRightIcon,
	CheckIcon,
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
import { PARSER_TECHNOLOGY } from "../model/document-parsers";
import type {
	DocumentParserInfo,
	DocumentParserName,
	ParserChoice,
} from "../model/index-options";
import { INDEX_LOOPS } from "./index-loops";
import { PickCard } from "./PickCard";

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
		<EyeIcon size={20} aria-hidden="true" />
	) : (
		<TextSearchIcon size={20} aria-hidden="true" />
	);
}

interface DocumentParserFieldProps {
	parsers: readonly DocumentParserInfo[];
	value: ParserChoice;
	pageCounts: PageCounts;
	/** The card of no parser of its own; a new knowledge base has none to offer. */
	inherited: {
		label: string;
		description: string;
		/** The parser that this choice already stands for. */
		parser: DocumentParserName;
	};
	/** The cards left out because the inherited one means the same. */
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
	const titleId = useId();
	const shownParsers = parsers.filter(
		(parser) => parser.parser !== hiddenParser,
	);
	const chosenParser = shownParsers.find(
		(parser) => parser.parser === value.parser,
	);
	return (
		<fieldset
			className="form-step"
			disabled={disabled}
			aria-labelledby={titleId}
		>
			<legend className="form-step-title">
				<DocumentIcon aria-hidden="true" />
				<LoopLabel loop={INDEX_LOOPS.documentParser} id={titleId}>
					Document parser
				</LoopLabel>
			</legend>
			<div className="pick-grid pick-grid-thirds">
				<PickCard
					name={groupName}
					value="inherited"
					checked={!value.parser}
					mark={<ParserMark parser={inherited.parser} />}
					title={inherited.label}
					technology={PARSER_TECHNOLOGY[inherited.parser]}
					summary={inherited.description}
					onChoose={() => onChange(parserChoiceOf(null))}
				>
					<ParserWork work="Free" />
				</PickCard>
				{shownParsers.map((parser) => (
					<PickCard
						key={parser.parser}
						name={groupName}
						value={parser.parser}
						checked={value.parser === parser.parser}
						disabled={parser.unavailable_reason !== null}
						mark={<ParserMark parser={parser.parser} />}
						title={parser.label}
						technology={PARSER_TECHNOLOGY[parser.parser]}
						summary={parser.description}
						onChoose={() => onChange(parserChoiceOf(parser))}
					>
						{parser.unavailable_reason ? (
							<p className="chunk-context-note">
								<InfoIcon size={14} aria-hidden="true" />
								<span>
									{parser.unavailable_reason}{" "}
									<Link to="/providers">
										Open Models
										<ArrowRightIcon size={12} aria-hidden="true" />
									</Link>
								</span>
							</p>
						) : (
							<ParserWork
								work={describeParserWork(parser, pageCounts[parser.parser])}
								isPaid={parser.is_paid}
							/>
						)}
					</PickCard>
				))}
			</div>
			{chosenParser && chosenParser.models.length > 1 && (
				<ParserModelSelect
					parser={chosenParser}
					model={value.parser_model ?? chosenParser.models[0]}
					onChange={(parser_model) =>
						onChange({ parser: chosenParser.parser, parser_model })
					}
				/>
			)}
		</fieldset>
	);
}

function ParserWork({
	work,
	isPaid = false,
}: {
	work: string;
	isPaid?: boolean;
}) {
	const Icon = isPaid ? CoinsIcon : CheckIcon;
	return (
		<p className="chunk-context-note">
			<Icon size={14} aria-hidden="true" />
			<span>{work}</span>
		</p>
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
		<div className="field parser-model">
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
