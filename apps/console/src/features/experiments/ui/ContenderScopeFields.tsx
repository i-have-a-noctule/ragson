import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { knowledgeBaseVocabularyQueryOptions } from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { CompactBooleanSetting } from "@/shared/ui/CompactSetting";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { ClockIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";
import type { ContenderDraft } from "../model/contender-draft";
import {
	SCOPE_VALUE_FIELDS,
	scopeChangeCount,
	scopeHasValue,
	scopeLabel,
	withToggledValue,
} from "../model/contender-scope";

interface ContenderScopeFieldsProps {
	contender: ContenderDraft;
	knowledgeBaseId: string | null;
	onChange: (contender: ContenderDraft) => void;
}

/** The retrieval scope of a contender, folded under its retrieval stage like an advanced setting. */
export function ContenderScopeFields({
	contender,
	knowledgeBaseId,
	onChange,
}: ContenderScopeFieldsProps) {
	const [isOpen, setIsOpen] = useState(false);
	const vocabulary = useQuery({
		...knowledgeBaseVocabularyQueryOptions(knowledgeBaseId ?? ""),
		enabled: knowledgeBaseId !== null && isOpen,
	});
	const { scope } = contender;
	const changedCount = scopeChangeCount(scope);
	const id = `${contender.contenderId}-scope`;
	return (
		<Collapsible open={isOpen} onOpenChange={setIsOpen}>
			{!isOpen && changedCount > 0 && (
				<p className="hint contender-scope-summary">{scopeLabel(scope)}</p>
			)}
			<CollapsibleTrigger>
				{changedCount > 0 ? `Scope (${changedCount} changed)` : "Scope"}
			</CollapsibleTrigger>
			<CollapsibleContent className="contender-stage-settings">
				{knowledgeBaseId === null && (
					<p className="hint">Pick a knowledge base to choose a scope.</p>
				)}
				{vocabulary.isPending && knowledgeBaseId !== null && (
					<Loader size="inline" motion="trace" label="Reading the values" />
				)}
				{vocabulary.isError && (
					<Alert>
						{messageOf(vocabulary.error, "The values could not be read.")}
					</Alert>
				)}
				{vocabulary.data &&
					SCOPE_VALUE_FIELDS.map(({ field, wireField, label }) => {
						const values = vocabulary.data[wireField];
						if (values.length === 0) return null;
						return (
							<fieldset key={field} className="contender-scope-field">
								<legend className="field-label">{label}</legend>
								<div className="options">
									{values.map((value) => (
										<OptionCheckbox
											key={value}
											title={value}
											isLight
											checked={scopeHasValue(scope, field, value)}
											onCheckedChange={() =>
												onChange({
													...contender,
													scope: withToggledValue(scope, field, value),
												})
											}
										/>
									))}
								</div>
							</fieldset>
						);
					})}
				<CompactBooleanSetting
					id={`${id}-fresh`}
					label="Fresh documents only"
					icon={ClockIcon}
					guidance="Off by default. On leaves out the documents whose stale date has passed."
					isChanged={scope.excludeStale}
					checked={scope.excludeStale}
					onCheckedChange={(excludeStale) =>
						onChange({ ...contender, scope: { ...scope, excludeStale } })
					}
				/>
			</CollapsibleContent>
		</Collapsible>
	);
}
