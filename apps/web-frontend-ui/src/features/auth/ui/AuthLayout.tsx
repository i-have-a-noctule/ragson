import type { ReactNode } from "react";

import { useBackendHealth } from "@/features/health";

type SignalLevel = "ok" | "busy" | "alert";

const BACKEND_LEVELS: Record<string, SignalLevel> = {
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

/** The gate screens (setup, sign-in): the Ragson bowler at the left, the form on the canvas at the right. */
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
						<img className="auth-brand-mark" src="/ragson-mark.png" alt="" />
						<span className="auth-brand-name">Ragson</span>
						<span className="auth-status">
							<span
								className="signal-led"
								data-level={BACKEND_LEVELS[backend.state] ?? "busy"}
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
