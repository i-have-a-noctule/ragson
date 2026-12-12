import type { ReactNode } from "react";

import { type BackendHealth, useBackendHealth } from "@/features/health";

type SignalLevel = "ok" | "busy" | "alert";

const BACKEND_LEVELS: Record<BackendHealth["state"], SignalLevel> = {
	ok: "ok",
	syncing: "busy",
	checking: "busy",
	degraded: "alert",
	down: "alert",
};

interface AuthLayoutProps {
	title: string;
	description: string;
	children: ReactNode;
}

export function AuthLayout({ title, description, children }: AuthLayoutProps) {
	const backend = useBackendHealth();
	return (
		<div className="auth-page">
			<div className="auth-visual" aria-hidden="true">
				<img src="/sign-in-bowler.jpg" alt="" />
			</div>
			<main className="auth-main">
				<div className="auth-column">
					<div className="auth-brand">
						<img
							className="auth-brand-logo"
							src="/brand/logo/ragson-logo-horizontal-on-dark.svg"
							alt="Ragson"
							width="776"
							height="197"
						/>
						<span className="auth-status">
							<span
								className="signal-led"
								data-level={BACKEND_LEVELS[backend.state]}
								aria-hidden="true"
							/>
							{backend.text}
						</span>
					</div>
					<header className="auth-heading">
						<h1 className="display">{title}</h1>
						<p className="subhead">{description}</p>
					</header>
					{children}
				</div>
			</main>
		</div>
	);
}
