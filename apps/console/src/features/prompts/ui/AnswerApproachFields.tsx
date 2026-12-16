import { DocumentIcon, ScrollTextIcon, TagIcon } from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import {
	APPROACH_MAXIMUM_CHARACTERS,
	type PromptFormErrors,
	type PromptFormValues,
} from "../model/prompt-form";

interface AnswerApproachFieldsProps {
	values: PromptFormValues;
	errors: PromptFormErrors;
	onChange: (values: PromptFormValues) => void;
}

/** The three fields of a saved approach; the answer rules around it stay locked. */
export function AnswerApproachFields({
	values,
	errors,
	onChange,
}: AnswerApproachFieldsProps) {
	return (
		<div className="prompt-fields">
			<div className="field">
				<Label htmlFor="approach-name" icon={TagIcon}>
					Approach name
				</Label>
				<Input
					id="approach-name"
					value={values.name}
					onChange={(event) =>
						onChange({ ...values, name: event.target.value })
					}
					aria-invalid={errors.name ? true : undefined}
					aria-describedby={
						errors.name
							? "approach-name-hint approach-name-error"
							: "approach-name-hint"
					}
				/>
				<p className="hint" id="approach-name-hint">
					Shows in the Answer approach picker of each contender.
				</p>
				{errors.name && (
					<p className="field-error" id="approach-name-error" role="alert">
						{errors.name}
					</p>
				)}
			</div>
			<div className="field">
				<Label htmlFor="approach-description" icon={DocumentIcon}>
					Approach description
				</Label>
				<Input
					id="approach-description"
					value={values.description}
					onChange={(event) =>
						onChange({ ...values, description: event.target.value })
					}
					aria-invalid={errors.description ? true : undefined}
					aria-describedby={
						errors.description ? "approach-description-error" : undefined
					}
				/>
				{errors.description && (
					<p
						className="field-error"
						id="approach-description-error"
						role="alert"
					>
						{errors.description}
					</p>
				)}
			</div>
			<div className="field">
				<Label htmlFor="approach-text" icon={ScrollTextIcon}>
					Approach
				</Label>
				<Textarea
					id="approach-text"
					rows={8}
					value={values.text}
					maxLength={APPROACH_MAXIMUM_CHARACTERS}
					onChange={(event) =>
						onChange({ ...values, text: event.target.value })
					}
					aria-invalid={errors.text ? true : undefined}
					aria-describedby="approach-text-hint"
				/>
				<p className="hint" id="approach-text-hint">
					{`It sits between the role line and the answer rules of every answer prompt. ${values.text.length} of ${APPROACH_MAXIMUM_CHARACTERS} characters. Keep per-question values out: the instruction is the shared prefix a provider caches.`}
				</p>
				{errors.text && (
					<p className="field-error" role="alert">
						{errors.text}
					</p>
				)}
			</div>
		</div>
	);
}
