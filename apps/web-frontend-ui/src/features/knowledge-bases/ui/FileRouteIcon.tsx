import {
	AlertIcon,
	DocumentIcon,
	type IconComponent,
	ImageIcon,
	Table2Icon,
} from "@/shared/ui/icons";
import type { FileRouteGroupName } from "../model/file-routes";

const ROUTE_ICONS: Record<FileRouteGroupName, IconComponent> = {
	documents: DocumentIcon,
	tables: Table2Icon,
	images: ImageIcon,
	unsupported: AlertIcon,
};

export function FileRouteIcon({
	route,
	className,
}: {
	route: FileRouteGroupName;
	className?: string;
}) {
	const Icon = ROUTE_ICONS[route];
	return <Icon className={className} aria-hidden="true" />;
}
