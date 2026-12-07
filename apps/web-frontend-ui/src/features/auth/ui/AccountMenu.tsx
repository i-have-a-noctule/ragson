import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import {
	ArrowRight,
	CircleAlert,
	EllipsisVertical,
	KeyRound,
	LogOut,
} from "lucide-react";
import { type ReactNode, useState } from "react";

import { messageOf } from "@/shared/api/api-error";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { useSidebar } from "@/shared/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { useSignOut } from "../api/auth-mutations";
import { authQueries } from "../api/auth-queries";
import { accountInitial } from "../model/account-initial";
import { SIGN_IN_PATH } from "../model/auth-redirect";

const ACCOUNT_LABEL = "Account";
const SIGN_OUT_FAILED_MESSAGE = "The sign-out failed. Try again.";

function AccountAvatar({ username }: { username: string }) {
	return (
		<span className="account-avatar" aria-hidden="true">
			{accountInitial(username)}
		</span>
	);
}

function NamedWhenCompact({
	isCompact,
	side,
	children,
}: {
	isCompact: boolean;
	side: "right" | "bottom";
	children: ReactNode;
}) {
	if (!isCompact) return children;
	return (
		<Tooltip>
			<TooltipTrigger asChild>{children}</TooltipTrigger>
			<TooltipContent side={side}>{ACCOUNT_LABEL}</TooltipContent>
		</Tooltip>
	);
}

/** The account row at the foot of the section rail. Its popover is part of the control, not a navigation level. */
export function AccountMenu({ isLabelVisible }: { isLabelVisible: boolean }) {
	const session = useQuery(authQueries.session());
	const signOut = useSignOut();
	const { href } = useLocation();
	const { isMobile } = useSidebar();
	const [isOpen, setIsOpen] = useState(false);
	const username = session.data?.username ?? "";

	const signOutEverywhere = () =>
		signOut.mutate(undefined, {
			onSuccess: () => window.location.assign(SIGN_IN_PATH),
		});

	return (
		<Popover open={isOpen} onOpenChange={setIsOpen}>
			<NamedWhenCompact
				isCompact={!isLabelVisible || isMobile}
				side={isMobile ? "bottom" : "right"}
			>
				<PopoverTrigger asChild>
					<button
						type="button"
						className="rail-item account-trigger"
						aria-label={`${ACCOUNT_LABEL}: ${username}`}
					>
						<AccountAvatar username={username} />
						<span className="rail-label account-trigger-name">{username}</span>
						<EllipsisVertical
							className="rail-label account-trigger-more"
							aria-hidden="true"
						/>
					</button>
				</PopoverTrigger>
			</NamedWhenCompact>
			<PopoverContent
				side={isMobile ? "bottom" : "right"}
				align="end"
				className="account-menu"
			>
				<p className="account-menu-identity">
					<AccountAvatar username={username} />
					<span className="account-menu-username">{username}</span>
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
					tone="danger"
					className="account-menu-sign-out"
					disabled={signOut.isPending}
					onClick={signOutEverywhere}
				>
					<LogOut size={14} aria-hidden="true" />
					{signOut.isPending ? "Signing out" : "Sign out"}
				</Button>
				{signOut.isError && (
					<p className="account-menu-error" role="alert">
						<CircleAlert size={14} aria-hidden="true" />
						{messageOf(signOut.error, SIGN_OUT_FAILED_MESSAGE)}
					</p>
				)}
			</PopoverContent>
		</Popover>
	);
}
