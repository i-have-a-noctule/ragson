import { useQuery } from "@tanstack/react-query";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	CheckIcon,
	LockIcon,
	RotateCcwIcon,
	ScrollTextIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Section } from "@/shared/ui/Section";
import { promptQueryOptions, usePrompts } from "../api/prompt-queries";
import { DIRECT_APPROACH_ID } from "../model/prompt-form";
import type { PromptEntry } from "../model/prompt-types";

interface AnswerApproachPromptsProps {
	approach: PromptEntry;
	onUse: () => void;
	onCancel: () => void;
}

/** The full prompt view of the approaches drawer: the approach, the locked rules and each answer prompt. */
export function AnswerApproachPrompts({
	approach,
	onUse,
	onCancel,
}: AnswerApproachPromptsProps) {
	const detail = useQuery(promptQueryOptions(approach.prompt_id));
	const answerRules = usePrompts().data?.contract;
	return (
		<>
			{detail.isPending && <Loader size="block" label="Loading the prompt" />}
			{detail.isError && (
				<Alert>
					<span>{messageOf(detail.error, "Could not load this prompt.")}</span>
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
			{detail.data && (
				<div className="section-stack">
					<Section
						icon={ScrollTextIcon}
						title="Approach"
						titleId="approach-prompt-title"
					>
						{approach.prompt_id === DIRECT_APPROACH_ID ? (
							<p className="hint">
								Direct adds no approach, so every answer prompt is the one every
								experiment used before approaches.
							</p>
						) : (
							<pre className="prompt-text scroll-visible">
								{detail.data.text}
							</pre>
						)}
					</Section>
					{answerRules && (
						<Section
							icon={LockIcon}
							title="Answer rules"
							titleId="approach-rules-title"
							aside={<span className="mc-sub">Locked</span>}
						>
							<p className="hint">
								Every answer prompt ends with these rules, so contenders differ
								by their approach and retrieval, never by the rules the judge
								relies on.
							</p>
							<pre className="prompt-text scroll-visible">{answerRules}</pre>
						</Section>
					)}
					{detail.data.rendered.map((rendered) => (
						<Section
							key={rendered.prompt_name}
							icon={ScrollTextIcon}
							title={rendered.used_by}
							titleId={`approach-rendered-${rendered.prompt_name}`}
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
			<div className="drawer-actions">
				<Button type="button" variant="quiet" onClick={onCancel}>
					<XIcon size={14} aria-hidden="true" />
					Cancel
				</Button>
				<Button type="button" variant="primary" onClick={onUse}>
					<CheckIcon size={14} aria-hidden="true" />
					Use this approach
				</Button>
			</div>
		</>
	);
}
