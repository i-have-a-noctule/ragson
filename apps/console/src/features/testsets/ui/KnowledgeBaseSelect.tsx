import { Link } from "@tanstack/react-router";
import {
	describeKnowledgeBaseChoice,
	displayNameOf,
	orderKnowledgeBaseChoices,
	useKnowledgeBases,
} from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { ArrowRightIcon, CheckIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";

const MAXIMUM_RADIO_OPTIONS = 6;
const MISSING_KNOWLEDGE_BASE_META = "not found on disk";

interface KnowledgeBaseSelectProps {
	id: string;
	value: string | null;
	disabled?: boolean;
	onChange: (knowledgeBaseId: string) => void;
}

export function KnowledgeBaseSelect({
	id,
	value,
	disabled,
	onChange,
}: KnowledgeBaseSelectProps) {
	const knowledgeBases = useKnowledgeBases();
	if (knowledgeBases.isPending)
		return (
			<Loader size="inline" motion="trace" label="Loading knowledge bases" />
		);
	if (knowledgeBases.isError)
		return (
			<Alert>
				{messageOf(knowledgeBases.error, "Could not load the knowledge bases.")}
			</Alert>
		);
	const orderedKnowledgeBases = orderKnowledgeBaseChoices(knowledgeBases.data);
	const knowledgeBaseIds = orderedKnowledgeBases.map(
		(knowledgeBase) => knowledgeBase.id,
	);
	const namesById = new Map(
		knowledgeBases.data.map((knowledgeBase) => [
			knowledgeBase.id,
			displayNameOf(knowledgeBase),
		]),
	);
	const metaById = new Map(
		knowledgeBases.data.map((knowledgeBase) => [
			knowledgeBase.id,
			`${describeKnowledgeBaseChoice(knowledgeBase)}${knowledgeBase.ingested ? "" : " · No index"}`,
		]),
	);
	const isUnlisted = value !== null && !knowledgeBaseIds.includes(value);
	const choices = isUnlisted ? [...knowledgeBaseIds, value] : knowledgeBaseIds;
	if (choices.length === 0)
		return (
			<p className="hint">
				No knowledge bases yet.{" "}
				<Link to="/knowledge-bases/new">
					Create one
					<ArrowRightIcon size={12} aria-hidden="true" />
				</Link>{" "}
				first.
			</p>
		);
	if (choices.length > MAXIMUM_RADIO_OPTIONS)
		return (
			<Select value={value ?? ""} disabled={disabled} onValueChange={onChange}>
				<SelectTrigger id={id} aria-label="Knowledge base">
					<SelectValue placeholder="Pick a knowledge base" />
				</SelectTrigger>
				<SelectContent>
					{choices.map((knowledgeBaseId) => (
						<SelectItem
							key={knowledgeBaseId}
							value={knowledgeBaseId}
							description={
								metaById.get(knowledgeBaseId) ?? MISSING_KNOWLEDGE_BASE_META
							}
						>
							{namesById.get(knowledgeBaseId) ?? knowledgeBaseId}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		);
	return (
		<div className="options options-inline" id={id}>
			{choices.map((knowledgeBaseId) => (
				<label key={knowledgeBaseId} className="option option-light">
					<input
						type="radio"
						name={id}
						value={knowledgeBaseId}
						checked={value === knowledgeBaseId}
						disabled={disabled}
						onChange={() => onChange(knowledgeBaseId)}
					/>
					<span className="option-box" aria-hidden="true">
						<CheckIcon />
					</span>
					<span className="option-text">
						<span className="option-title">
							{namesById.get(knowledgeBaseId) ?? knowledgeBaseId}
						</span>
						<span className="option-meta">
							{metaById.get(knowledgeBaseId) ?? MISSING_KNOWLEDGE_BASE_META}
						</span>
					</span>
				</label>
			))}
		</div>
	);
}
