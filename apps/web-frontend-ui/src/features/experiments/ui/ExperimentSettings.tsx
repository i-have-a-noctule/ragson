import { Link } from "@tanstack/react-router";
import { ArrowRight, Plug } from "lucide-react";

import { ProviderRolePickers } from "@/features/providers";

export function ExperimentSettings() {
	return (
		<div className="side-group">
			<section
				className="side-card"
				aria-labelledby="experiment-providers-title"
			>
				<div className="side-card-head">
					<h2 className="side-card-title" id="experiment-providers-title">
						<Plug className="title-icon" aria-hidden="true" />
						Providers
					</h2>
					<Link className="side-field-action" to="/providers">
						Manage
						<ArrowRight size={12} aria-hidden="true" />
					</Link>
				</div>
				<ProviderRolePickers />
			</section>
		</div>
	);
}
