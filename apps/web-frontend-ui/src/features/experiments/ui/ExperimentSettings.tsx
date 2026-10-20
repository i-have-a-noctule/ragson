import { Link } from "@tanstack/react-router";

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
						Providers
					</h2>
					<Link className="side-field-action" to="/providers">
						Manage
					</Link>
				</div>
				<ProviderRolePickers />
			</section>
		</div>
	);
}
