import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	LockIcon,
	PencilIcon,
	RotateCcwIcon,
	ScrollTextIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Section } from "@/shared/ui/Section";
import { useDeletePrompts } from "../api/prompt-mutations";
import { promptQueryOptions, usePrompts } from "../api/prompt-queries";
import { DIRECT_APPROACH_ID, isSavedPrompt } from "../model/prompt-form";

/** Level 2: one approach, the locked answer rules and every answer prompt it renders. */
export function PromptDetailPage({ promptId }: { promptId: string }) {
	const navigate = useNavigate();
	const detail = useQuery(promptQueryOptions(promptId));
	const list = usePrompts();
	const deletePrompts = useDeletePrompts();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const prompt = detail.data;

	const remove = async () => {
		setFailureMessage(null);
		try {
			const result = await deletePrompts.mutateAsync([promptId]);
			const failure = batchFailureMessage(result, () => prompt?.name ?? "");
			if (failure) setFailureMessage(failure);
			else void navigate({ to: "/prompts" });
		} catch (error) {
			setFailureMessage(messageOf(error, "The prompt could not be deleted."));
		}
	};

	return (
		<div className="workspace-section">
			<div className="history-detail">
				<BackLink to="/prompts" label="Prompts" />
				<PageHeader
					icon={ScrollTextIcon}
					title={prompt?.name ?? "Prompt"}
					titleId="prompt-detail-title"
					description={prompt?.description || undefined}
					actions={
						prompt &&
						isSavedPrompt(prompt) && (
							<>
								<Button asChild variant="secondary">
									<Link
										to="/prompts/$promptId/edit"
										params={{ promptId }}
										search={{ from: "details" }}
									>
										<PencilIcon size={14} aria-hidden="true" />
										Edit
									</Link>
								</Button>
								<ConfirmButton
									variant="quiet"
									tone="danger"
									labelIcon={TrashIcon}
									label="Delete"
									confirmLabel="Delete for good"
									confirmNote="Experiments that ran with it keep their copy."
									onConfirm={remove}
								/>
							</>
						)
					}
				/>
				{failureMessage && <Alert>{failureMessage}</Alert>}
				{detail.isPending && (
					<Loader size="page" motion="pulse" label="Loading the prompt" />
				)}
				{detail.isError && (
					<Alert>
						<span>
							{messageOf(detail.error, "Could not load this prompt.")}
						</span>
						{isRetryable(detail.error) && (
							<Button
								type="button"
								variant="quiet"
								onClick={() => void detail.refetch()}
							>
								<RotateCcwIcon size={14} aria-hidden="true" />
								Try again
							</Button>
						)}
					</Alert>
				)}
				{prompt && (
					<div className="section-stack">
						<Section
							icon={ScrollTextIcon}
							title="Approach"
							titleId="prompt-approach-title"
						>
							{prompt.prompt_id === DIRECT_APPROACH_ID ? (
								<p className="hint">
									Direct adds no approach, so every answer prompt is the one
									every experiment used before approaches.
								</p>
							) : (
								<pre className="prompt-text scroll-visible">{prompt.text}</pre>
							)}
						</Section>
						{list.data && (
							<Section
								icon={LockIcon}
								title="Answer rules"
								titleId="prompt-contract-title"
								aside={<span className="mc-sub">Locked</span>}
							>
								<p className="hint">
									Every answer prompt ends with these rules, so contenders
									differ by their approach and retrieval, never by the rules the
									judge relies on.
								</p>
								<pre className="prompt-text scroll-visible">
									{list.data.contract}
								</pre>
							</Section>
						)}
						{prompt.rendered.map((rendered) => (
							<Section
								key={rendered.prompt_name}
								icon={ScrollTextIcon}
								title={rendered.used_by}
								titleId={`prompt-rendered-${rendered.prompt_name}`}
								aside={
									<span className="mc-sub mc-mono">
										{`${rendered.prompt_name} · ${rendered.version}`}
									</span>
								}
							>
								<pre className="prompt-text scroll-visible">
									{rendered.instruction}
								</pre>
							</Section>
						))}
					</div>
				)}
			</div>
		</div>
	);
}
