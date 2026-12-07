import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { ArrowRight, CircleUserRound, KeyRound, LogOut } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/IconButton";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { useSignOut } from "../api/auth-mutations";
import { authQueries } from "../api/auth-queries";
import { SIGN_IN_PATH } from "../model/auth-redirect";

/** The account control in the top bar. Its popover is part of the control, not a navigation level. */
export function AccountMenu() {
	const session = useQuery(authQueries.session());
	const signOut = useSignOut();
	const { href } = useLocation();
	const [isOpen, setIsOpen] = useState(false);

	async function signOutEverywhere() {
		await signOut.mutateAsync();
		window.location.assign(SIGN_IN_PATH);
	}

	return (
		<Popover open={isOpen} onOpenChange={setIsOpen}>
			<PopoverTrigger asChild>
				<IconButton icon={CircleUserRound} label="Account" />
			</PopoverTrigger>
			<PopoverContent align="end" className="account-menu">
				<p className="account-menu-identity">
					<span className="hint">Signed in as</span>
					<span className="account-menu-username">
						{session.data?.username ?? ""}
					</span>
				</p>
				<Button asChild variant="text">
					<Link
						to="/account/password"
						search={{ from: href }}
						onClick={() => setIsOpen(false)}
					>
						<KeyRound size={14} aria-hidden="true" />
						Change password
						<ArrowRight size={14} aria-hidden="true" />
					</Link>
				</Button>
				<Button
					type="button"
					variant="text"
					disabled={signOut.isPending}
					onClick={() => void signOutEverywhere()}
				>
					<LogOut size={14} aria-hidden="true" />
					{signOut.isPending ? "Signing out" : "Sign out"}
				</Button>
			</PopoverContent>
		</Popover>
	);
}
