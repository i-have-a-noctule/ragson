import { Dialog as DialogPrimitive } from "radix-ui";
import { Button } from "@/shared/ui/button";
import { ExplainerPlayer } from "@/shared/ui/explainer/ExplainerPlayer";
import { CheckIcon } from "@/shared/ui/icons";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import {
	ENRICHMENT_COPY,
	ENRICHMENT_ORDER,
	type EnrichmentTechnique,
} from "../model/query-enrichment";
import { ENRICHMENT_SCENES } from "./enrichment-scenes";

interface QueryEnrichmentExplainerProps {
	/** The technique on show; null closes the drawer. */
	technique: EnrichmentTechnique | null;
	/** The label of the footer action, or null when the technique cannot be turned on from here. */
	turnOnLabel: string | null;
	onTechniqueChange: (technique: EnrichmentTechnique) => void;
	onTurnOn: (technique: EnrichmentTechnique) => void;
	onClose: () => void;
}

function TechniqueSwitch({
	technique,
	onTechniqueChange,
}: {
	technique: EnrichmentTechnique;
	onTechniqueChange: (technique: EnrichmentTechnique) => void;
}) {
	return (
		<div
			className="segmented segmented-compact enrichment-technique-switch"
			role="radiogroup"
			aria-label="Technique"
		>
			{ENRICHMENT_ORDER.map((option) => {
				const Icon = ENRICHMENT_COPY[option].icon;
				return (
					<label key={option}>
						<input
							type="radio"
							name="query_enrichment_technique"
							checked={technique === option}
							onChange={() => onTechniqueChange(option)}
						/>
						<Icon size={14} aria-hidden="true" />
						{ENRICHMENT_COPY[option].label}
					</label>
				);
			})}
		</div>
	);
}

function ExplainerColumns({ technique }: { technique: EnrichmentTechnique }) {
	const copy = ENRICHMENT_COPY[technique];
	return (
		<div className="explainer-columns">
			<section
				className="explainer-section"
				aria-labelledby="enrichment-good-for-title"
			>
				<h3 className="explainer-section-title" id="enrichment-good-for-title">
					Good for
				</h3>
				<ul className="explainer-caveats">
					{copy.goodFor.map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			</section>
			<section
				className="explainer-section"
				aria-labelledby="enrichment-watch-out-title"
			>
				<h3 className="explainer-section-title" id="enrichment-watch-out-title">
					Watch out for
				</h3>
				<ul className="explainer-caveats">
					{copy.watchOutFor.map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			</section>
		</div>
	);
}

/** Level 3: plays how each query enrichment technique changes the question before search. */
export function QueryEnrichmentExplainer({
	technique,
	turnOnLabel,
	onTechniqueChange,
	onTurnOn,
	onClose,
}: QueryEnrichmentExplainerProps) {
	return (
		<SideDrawer
			isOpen={technique !== null}
			isWide
			title="Query enrichment"
			description="Change the question before search. Each contender turns techniques on."
			onClose={onClose}
		>
			{technique && (
				<>
					<TechniqueSwitch
						technique={technique}
						onTechniqueChange={onTechniqueChange}
					/>
					<ExplainerPlayer
						scene={ENRICHMENT_SCENES[technique].scene}
						approach={ENRICHMENT_SCENES[technique].approach}
						title={`how ${ENRICHMENT_COPY[technique].label.toLowerCase()} changes the question`}
						sceneKey={technique}
					/>
					<ExplainerColumns technique={technique} />
					<div className="drawer-actions">
						<Button asChild variant="quiet">
							<DialogPrimitive.Close>Close</DialogPrimitive.Close>
						</Button>
						{turnOnLabel && (
							<Button
								type="button"
								variant="primary"
								onClick={() => onTurnOn(technique)}
							>
								<CheckIcon size={14} aria-hidden="true" />
								{turnOnLabel}
							</Button>
						)}
					</div>
				</>
			)}
		</SideDrawer>
	);
}
