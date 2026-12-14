import { useNavigate } from "@tanstack/react-router";
import { BackLink } from "@/shared/ui/BackLink";
import type { ConnectionFormReturn } from "../model/connection-form-return";
import { ROLE_TITLES } from "../model/role-tabs";

/** The Back link of the add and edit screens: it returns to the screen that opened them. */
export function ReturnLink({ target }: { target: ConnectionFormReturn }) {
	switch (target.screen) {
		case "details":
			return (
				<BackLink
					to="/providers/connections/$connectionId"
					params={{ connectionId: target.connectionId }}
					search={target.search}
					label="Connection details"
				/>
			);
		case "role":
			return (
				<BackLink
					to="/providers/roles/$role"
					params={{ role: target.role }}
					label={`${ROLE_TITLES[target.role]} default`}
				/>
			);
		case "section":
			return <BackLink to="/providers" search={target.search} label="Models" />;
	}
}

/** Goes back to the screen that opened the add or edit screen, as its Back link does. */
export function useReturnTo(target: ConnectionFormReturn) {
	const navigate = useNavigate();
	return () => {
		switch (target.screen) {
			case "details":
				return void navigate({
					to: "/providers/connections/$connectionId",
					params: { connectionId: target.connectionId },
					search: target.search,
				});
			case "role":
				return void navigate({
					to: "/providers/roles/$role",
					params: { role: target.role },
				});
			case "section":
				return void navigate({ to: "/providers", search: target.search });
		}
	};
}
