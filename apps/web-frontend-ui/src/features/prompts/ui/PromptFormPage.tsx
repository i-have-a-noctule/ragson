import { useQuery } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { type SyntheticEvent, useRef, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	CheckIcon,
	DocumentIcon,
	LockIcon,
	ScrollTextIcon,
	TagIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Loader } from "@/shared/ui/Loader";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Section } from "@/shared/ui/Section";
import { StepBar } from "@/shared/ui/StepBar";
import { Textarea } from "@/shared/ui/textarea";
import { useCreatePrompt, useUpdatePrompt } from "../api/prompt-mutations";
import { promptQueryOptions, usePrompts } from "../api/prompt-queries";
import {
	APPROACH_MAXIMUM_CHARACTERS,
	EMPTY_PROMPT_FORM,
	formValuesOf,
	isFormChanged,
	type PromptFormErrors,
	type PromptFormSearch,
	type PromptFormValues,
	promptFormReturn,
	readPromptForm,
} from "../model/prompt-form";

interface PromptFormPageProps {
	/** None on the new screen; the saved prompt on the edit screen. */
	promptId: string | null;
	search: PromptFormSearch;
}

/** Level 2: write a new approach or edit a saved one; the answer rules stay read-only. */
export function PromptFormPage({ promptId, search }: PromptFormPageProps) {
	const existing = useQuery({
		...promptQueryOptions(promptId ?? ""),
		enabled: promptId !== null,
	});
	if (promptId !== null && existing.isPending)
		return <Loader size="page" motion="pulse" label="Loading the prompt" />;
	if (promptId !== null && existing.isError)
		return (
			<Alert>{messageOf(existing.error, "Could not load this prompt.")}</Alert>
		);
	const initial = existing.data
		? formValuesOf(existing.data)
		: EMPTY_PROMPT_FORM;
	return (
		<PromptForm
			key={promptId ?? "new"}
			promptId={promptId}
			initial={initial}
			search={search}
		/>
	);
}

function PromptForm({
	promptId,
	initial,
	search,
}: PromptFormPageProps & { initial: PromptFormValues }) {
	const navigate = useNavigate();
	const list = usePrompts();
	const create = useCreatePrompt();
	const update = useUpdatePrompt(promptId ?? "");
	const [values, setValues] = useState(initial);
	const [errors, setErrors] = useState<PromptFormErrors>({});
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const hasSaved = useRef(false);
	const isDirty = isFormChanged(initial, values);
	const leaveBlocker = useBlocker({
		shouldBlockFn: () => isDirty && !hasSaved.current,
		enableBeforeUnload: () => isDirty && !hasSaved.current,
		withResolver: true,
	});
	const formReturn = promptFormReturn(search, promptId);
	const back =
		formReturn.screen === "details" ? (
			<BackLink
				to="/prompts/$promptId"
				params={{ promptId: formReturn.promptId }}
				label="Prompt"
			/>
		) : (
			<BackLink to="/prompts" label="Prompts" />
		);
	const goBack = () => {
		if (formReturn.screen === "details")
			void navigate({
				to: "/prompts/$promptId",
				params: { promptId: formReturn.promptId },
			});
		else void navigate({ to: "/prompts" });
	};
	const isSaving = create.isPending || update.isPending;
	const change =
		(field: keyof PromptFormValues) => (event: { target: { value: string } }) =>
			setValues((current) => ({ ...current, [field]: event.target.value }));

	const save = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFailureMessage(null);
		const read = readPromptForm(values);
		if (!read.ok) {
			setErrors(read.errors);
			return;
		}
		setErrors({});
		try {
			if (promptId) await update.mutateAsync(read.write);
			else await create.mutateAsync(read.write);
			hasSaved.current = true;
			goBack();
		} catch (error) {
			setFailureMessage(messageOf(error, "The prompt could not be saved."));
		}
	};

	return (
		<div className="workspace-section">
			<div className="history-detail">
				{back}
				<PageHeader
					icon={ScrollTextIcon}
					title={promptId ? `Edit ${initial.name}` : "New prompt"}
					titleId="prompt-form-page-title"
					description="Write how the answer model works toward its answer. The answer rules stay the same."
				/>
				<form
					className="prompt-form"
					aria-labelledby="prompt-form-title"
					onSubmit={(event) => void save(event)}
				>
					<StepBar
						heading={
							<h2 className="panel-title" id="prompt-form-title">
								<ScrollTextIcon className="title-icon" aria-hidden="true" />
								Name and approach
							</h2>
						}
						actions={
							<>
								<Button type="button" variant="quiet" onClick={goBack}>
									<XIcon size={14} aria-hidden="true" />
									Cancel
								</Button>
								<Button type="submit" variant="primary" disabled={isSaving}>
									<CheckIcon size={14} aria-hidden="true" />
									Save
								</Button>
							</>
						}
					/>
					{leaveBlocker.status === "blocked" && (
						<Alert tone="notice">
							<span>
								This prompt is not saved. Leave and lose your changes?
							</span>
							<span className="run-actions">
								<Button
									type="button"
									variant="quiet"
									onClick={() => leaveBlocker.reset()}
								>
									<ArrowLeftIcon size={14} aria-hidden="true" />
									Stay here
								</Button>
								<Button
									type="button"
									variant="quiet"
									tone="danger"
									onClick={() => leaveBlocker.proceed()}
								>
									<ArrowRightIcon size={14} aria-hidden="true" />
									Leave without saving
								</Button>
							</span>
						</Alert>
					)}
					{failureMessage && <Alert>{failureMessage}</Alert>}
					<div className="section-stack">
						<Section
							icon={TagIcon}
							title="Approach"
							titleId="prompt-fields-title"
						>
							<div className="prompt-fields">
								<div className="field">
									<Label htmlFor="prompt-name" icon={TagIcon}>
										Name
									</Label>
									<Input
										id="prompt-name"
										value={values.name}
										onChange={change("name")}
										aria-invalid={errors.name ? true : undefined}
									/>
									{errors.name && <p className="field-error">{errors.name}</p>}
								</div>
								<div className="field">
									<Label htmlFor="prompt-description" icon={DocumentIcon}>
										Description
									</Label>
									<Input
										id="prompt-description"
										value={values.description}
										onChange={change("description")}
										aria-invalid={errors.description ? true : undefined}
									/>
									{errors.description && (
										<p className="field-error">{errors.description}</p>
									)}
								</div>
								<div className="field">
									<Label htmlFor="prompt-text" icon={ScrollTextIcon}>
										Approach
									</Label>
									<Textarea
										id="prompt-text"
										rows={8}
										value={values.text}
										maxLength={APPROACH_MAXIMUM_CHARACTERS}
										onChange={change("text")}
										aria-invalid={errors.text ? true : undefined}
										aria-describedby="prompt-text-hint"
									/>
									<p className="hint" id="prompt-text-hint">
										{`It sits between the role line and the answer rules of every answer prompt. ${values.text.length} of ${APPROACH_MAXIMUM_CHARACTERS} characters. Keep per-question values out: the instruction is the shared prefix a provider caches.`}
									</p>
									{errors.text && <p className="field-error">{errors.text}</p>}
								</div>
							</div>
						</Section>
						{list.data && (
							<Section
								icon={LockIcon}
								title="Answer rules"
								titleId="prompt-form-contract-title"
								aside={<span className="mc-sub">Locked</span>}
							>
								<pre className="prompt-text scroll-visible">
									{list.data.contract}
								</pre>
							</Section>
						)}
					</div>
				</form>
			</div>
		</div>
	);
}
