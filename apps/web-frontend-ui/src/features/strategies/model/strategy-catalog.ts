import type {
	StrategyInfo,
	StrategyName,
	StrategyParameterCatalog,
	UnavailableStrategies,
} from "./strategy-types";

export const NO_UNAVAILABLE_STRATEGIES: UnavailableStrategies = new Map();

const UNAVAILABLE_FALLBACK_REASON =
	"Unavailable with the current infrastructure.";

// Same order as the backend README; the batch job runs strategies in this order.
export const STRATEGIES: StrategyInfo[] = [
	{
		id: "simple",
		label: "Simple",
		shortLabel: "Simple",
		pipeline: "vector → answer",
		description: "Semantic vector search, then one answer call.",
	},
	{
		id: "hybrid_bm25",
		label: "Hybrid BM25",
		shortLabel: "Hybrid",
		pipeline: "vector + bm25 → rrf → answer",
		description: "Vector and BM25 results fused with reciprocal rank fusion.",
	},
	{
		id: "hybrid_bm25_rerank",
		label: "Hybrid + rerank",
		shortLabel: "Rerank",
		pipeline: "hybrid → llm rerank → answer",
		description: "Hybrid candidates, reordered by an LLM listwise reranker.",
	},
	{
		id: "evidence_judge",
		label: "Evidence judge",
		shortLabel: "Judge",
		pipeline: "hybrid → evidence judge → answer",
		description:
			"An LLM judge weighs relevance, trust tier, status and staleness.",
	},
	{
		id: "knowledge_graph",
		label: "Knowledge graph",
		shortLabel: "Graph",
		pipeline: "vector seeds → graph expand → answer",
		description:
			"Vector seeds expanded through the Neo4j concept graph, scores decay per hop.",
	},
	{
		id: "multi_query",
		label: "Multi-query",
		shortLabel: "Multi-Q",
		pipeline: "llm variants → vector × n → rrf → answer",
		description:
			"The LLM rewrites the question several ways and the results are fused.",
	},
	{
		id: "agentic",
		label: "Agentic",
		shortLabel: "Agentic",
		pipeline: "agent loop: search, read, follow links, query tables",
		description:
			"An agent decides what to search, which concepts and documents to read, which links to follow and which tables to query.",
	},
];

export const STRATEGY_NAMES: StrategyName[] = STRATEGIES.map(
	(strategy) => strategy.id,
);

const STRATEGIES_BY_ID = new Map(
	STRATEGIES.map((strategy) => [strategy.id, strategy]),
);

export function strategyInfo(id: StrategyName): StrategyInfo {
	return (
		STRATEGIES_BY_ID.get(id) ?? {
			id,
			label: id,
			shortLabel: id,
			pipeline: "",
			description: "",
		}
	);
}

export const isStrategyName = (candidate: string): candidate is StrategyName =>
	STRATEGY_NAMES.some((strategyName) => strategyName === candidate);

export function unavailableStrategiesOf(
	catalogs: StrategyParameterCatalog[],
): UnavailableStrategies {
	return new Map(
		catalogs
			.filter((catalog) => !catalog.available)
			.map((catalog) => [
				catalog.strategy,
				catalog.unavailable_reason ?? UNAVAILABLE_FALLBACK_REASON,
			]),
	);
}

export const orderedCatalogs = (catalogs: StrategyParameterCatalog[]) =>
	STRATEGIES.flatMap(
		(strategy) =>
			catalogs.find((catalog) => catalog.strategy === strategy.id) ?? [],
	);

export const comparedStrategies = (
	strategies: ReadonlySet<StrategyName>,
	unavailableStrategies: UnavailableStrategies,
) =>
	STRATEGY_NAMES.filter(
		(strategyName) =>
			strategies.has(strategyName) && !unavailableStrategies.has(strategyName),
	);
