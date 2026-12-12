import type { BrandLogoAsset } from "@/shared/ui/BrandLogo";
import type { InfrastructureType } from "./infrastructure-types";

const mono = (name: string): BrandLogoAsset => ({
	file: `${name}.svg`,
	tone: "mono",
});
const color = (name: string): BrandLogoAsset => ({
	file: `${name}.svg`,
	tone: "color",
});

// pgvector is a PostgreSQL extension and SQLite FTS5 a SQLite module; neither has a mark of its own.
export const STORAGE_LOGOS: Record<InfrastructureType, BrandLogoAsset> = {
	chroma: color("chroma"),
	qdrant: color("qdrant"),
	pgvector: color("postgresql"),
	weaviate: color("weaviate"),
	pinecone: mono("pinecone"),
	elasticsearch: color("elasticsearch"),
	opensearch: color("opensearch"),
	milvus: color("milvus"),
	lancedb: mono("lancedb"),
	s3_vectors: color("aws"),
	sqlite: mono("sqlite"),
	postgres: color("postgresql"),
	neo4j: color("neo4j"),
	memgraph: color("memgraph"),
	falkordb: color("falkordb"),
	ladybug: color("ladybug"),
	sqlite_fts5: mono("sqlite"),
	elasticsearch_bm25: color("elasticsearch"),
	opensearch_bm25: color("opensearch"),
};
