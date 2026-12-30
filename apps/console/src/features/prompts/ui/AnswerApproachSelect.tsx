import { Button } from "@/shared/ui/button";
import { CompactField } from "@/shared/ui/CompactSetting";
import { PencilIcon, ScrollTextIcon } from "@/shared/ui/icons";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { usePrompts } from "../api/prompt-queries";
import { DIRECT_APPROACH_ID, isSavedPrompt } from "../model/prompt-form";
import type { PromptEntry } from "../model/prompt-types";
import { ANSWER_APPROACH_LOOP } from "./answer-approach-loop";

interface AnswerApproachSelectProps {
	id: string;
	/** The chosen approach id; null is Direct. */
	value: string | null;
	/** The name shown while the list loads, so the field never reads empty. */
	valueName: string | null;
	onChange: (approach: PromptEntry | null) => void;
	/** Opens the drawer that writes and edits the saved approaches. */
	onManage: () => void;
}

/** The answer approach of one contender, in its Answer stage: built-in ones first, then saved ones. */
export function AnswerApproachSelect({
	id,
	value,
	valueName,
	onChange,
	onManage,
}: AnswerApproachSelectProps) {
	const prompts = usePrompts();
	const entries = prompts.data?.prompts ?? [];
	const builtIn = entries.filter((prompt) => !isSavedPrompt(prompt));
	const saved = entries.filter(isSavedPrompt);
	const selectedId = value ?? DIRECT_APPROACH_ID;
	const isListed = entries.some((prompt) => prompt.prompt_id === selectedId);
	const choose = (approachId: string) => {
		const entry = entries.find((prompt) => prompt.prompt_id === approachId);
		onChange(approachId === DIRECT_APPROACH_ID || !entry ? null : entry);
	};
	return (
		<CompactField
			id={id}
			label="Answer approach"
			icon={ScrollTextIcon}
			guidance="How the answer model works toward its answer. Direct keeps the answer prompt as it was; the answer rules never change."
			isChanged={value !== null}
			loop={ANSWER_APPROACH_LOOP}
		>
			<Select value={selectedId} onValueChange={choose}>
				<SelectTrigger id={id} className="compact-setting-select">
					<SelectValue placeholder={valueName ?? "Direct"} />
				</SelectTrigger>
				<SelectContent>
					{!isListed && (
						<SelectItem value={selectedId}>{valueName ?? "Direct"}</SelectItem>
					)}
					<SelectGroup>
						<SelectLabel>Built in</SelectLabel>
						{builtIn.map((prompt) => (
							<SelectItem key={prompt.prompt_id} value={prompt.prompt_id}>
								{prompt.name}
							</SelectItem>
						))}
					</SelectGroup>
					{saved.length > 0 && (
						<SelectGroup>
							<SelectLabel>Saved</SelectLabel>
							{saved.map((prompt) => (
								<SelectItem key={prompt.prompt_id} value={prompt.prompt_id}>
									{prompt.name}
								</SelectItem>
							))}
						</SelectGroup>
					)}
				</SelectContent>
			</Select>
			<Button
				type="button"
				variant="text"
				aria-haspopup="dialog"
				onClick={onManage}
			>
				<PencilIcon size={14} aria-hidden="true" />
				Edit approaches
			</Button>
		</CompactField>
	);
}
