import { queryOptions, useQuery } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import { POLL_INTERVAL_MS, pollUntilTerminal } from "@/shared/api/polling";
import type { DuelPairing, TieBreak } from "../model/experiment-types";

export const experimentKeys = {
	all: ["experiments"] as const,
	list: () => [...experimentKeys.all, "list"] as const,
	executionDefaults: () =>
		[...experimentKeys.all, "execution-defaults"] as const,
	detail: (experimentId: string) =>
		[...experimentKeys.all, "detail", experimentId] as const,
	comparison: (experimentId: string, baselineExperimentId: string) =>
		[
			...experimentKeys.all,
			"comparison",
			experimentId,
			baselineExperimentId,
		] as const,
	runAudit: (experimentId: string, caseId: string, contenderId: string) =>
		[
			...experimentKeys.all,
			"run-audit",
			experimentId,
			caseId,
			contenderId,
		] as const,
	report: (experimentId: string, tieBreak: TieBreak) =>
		[...experimentKeys.all, "report", experimentId, tieBreak] as const,
	duel: (experimentId: string, pairing: DuelPairing, tieBreak: TieBreak) =>
		[
			...experimentKeys.all,
			"duel",
			experimentId,
			pairing.firstContenderId,
			pairing.secondContenderId,
			tieBreak,
		] as const,
};

export const experimentsQueryOptions = () =>
	queryOptions({
		queryKey: experimentKeys.list(),
		queryFn: async () => dataOf(await api.GET("/experiments")),
	});

export const executionDefaultsQueryOptions = () =>
	queryOptions({
		queryKey: experimentKeys.executionDefaults(),
		queryFn: async () =>
			dataOf(await api.GET("/experiments/execution-defaults")),
	});

export const experimentQueryOptions = (experimentId: string) =>
	queryOptions({
		queryKey: experimentKeys.detail(experimentId),
		queryFn: async () =>
			dataOf(
				await api.GET("/experiments/{experiment_id}", {
					params: { path: { experiment_id: experimentId } },
				}),
			),
		refetchInterval: (query) => pollUntilTerminal(query.state.data?.status),
	});

export const experimentComparisonQueryOptions = (
	experimentId: string,
	baselineExperimentId: string,
) =>
	queryOptions({
		queryKey: experimentKeys.comparison(experimentId, baselineExperimentId),
		queryFn: async () =>
			dataOf(
				await api.GET("/experiments/{experiment_id}/comparison", {
					params: {
						path: { experiment_id: experimentId },
						query: { baseline_experiment_id: baselineExperimentId },
					},
				}),
			),
	});

export const experimentReportQueryOptions = (
	experimentId: string,
	tieBreak: TieBreak,
) =>
	queryOptions({
		queryKey: experimentKeys.report(experimentId, tieBreak),
		queryFn: async () =>
			dataOf(
				await api.GET("/experiments/{experiment_id}/report", {
					params: {
						path: { experiment_id: experimentId },
						query: { tie_break: tieBreak },
					},
				}),
			),
		refetchInterval: (query) => pollUntilTerminal(query.state.data?.status),
		placeholderData: (previous) =>
			previous?.experiment_id === experimentId ? previous : undefined,
	});

export const experimentDuelQueryOptions = (
	experimentId: string,
	pairing: DuelPairing,
	tieBreak: TieBreak,
	isExperimentLive: boolean,
) =>
	queryOptions({
		queryKey: experimentKeys.duel(experimentId, pairing, tieBreak),
		queryFn: async () =>
			dataOf(
				await api.GET("/experiments/{experiment_id}/duel", {
					params: {
						path: { experiment_id: experimentId },
						query: {
							first_contender_id: pairing.firstContenderId,
							second_contender_id: pairing.secondContenderId,
							tie_break: tieBreak,
						},
					},
				}),
			),
		refetchInterval: isExperimentLive ? POLL_INTERVAL_MS : false,
	});

export const runAuditQueryOptions = (
	experimentId: string,
	caseId: string,
	contenderId: string,
) =>
	queryOptions({
		queryKey: experimentKeys.runAudit(experimentId, caseId, contenderId),
		queryFn: async () =>
			dataOf(
				await api.GET(
					"/experiments/{experiment_id}/cases/{case_id}/runs/{contender_id}/audit",
					{
						params: {
							path: {
								experiment_id: experimentId,
								case_id: caseId,
								contender_id: contenderId,
							},
						},
					},
				),
			),
	});

export function useExperiments() {
	return useQuery(experimentsQueryOptions());
}
