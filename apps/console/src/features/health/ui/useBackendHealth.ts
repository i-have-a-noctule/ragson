import { useQuery } from "@tanstack/react-query";

import { healthQueryOptions } from "../api/health-queries";
import {
	type BackendHealth,
	CHECKING_HEALTH,
	DOWN_HEALTH,
	describeHealth,
} from "../model/backend-health";

export function useBackendHealth(): BackendHealth {
	const healthQuery = useQuery(healthQueryOptions());
	if (healthQuery.isFetching && !healthQuery.isSuccess) return CHECKING_HEALTH;
	if (healthQuery.isSuccess) return describeHealth(healthQuery.data);
	return healthQuery.isError ? DOWN_HEALTH : CHECKING_HEALTH;
}
