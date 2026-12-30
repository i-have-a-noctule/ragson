from collections.abc import Sequence
from typing import LiteralString

from ragson_sdk.knowledge.schemas import ConceptDoc

UPSERT_CONCEPTS_QUERY: LiteralString = """
UNWIND $concepts AS row
MERGE (c:Concept {knowledge_base_id: $knowledge_base_id, path: row.path})
SET c.title = row.title,
    c.type = row.concept_type,
    c.status = row.status,
    c.trust_tier = row.trust_tier,
    c.stale_after = row.stale_after,
    c.content_hash = row.content_hash
"""

UPSERT_LINKS_QUERY: LiteralString = """
UNWIND $links AS link
MERGE (source:Concept {knowledge_base_id: $knowledge_base_id, path: link.source})
MERGE (target:Concept {knowledge_base_id: $knowledge_base_id, path: link.target})
MERGE (source)-[:LINKS]->(target)
"""

DELETE_MISSING_QUERY: LiteralString = """
MATCH (c:Concept {knowledge_base_id: $knowledge_base_id})
WHERE NOT c.path IN $keep_paths
DETACH DELETE c
RETURN count(c) AS deleted
"""

NEIGHBORS_QUERY: LiteralString = """
MATCH (c:Concept {knowledge_base_id: $knowledge_base_id})-[:LINKS]-
      (n:Concept {knowledge_base_id: $knowledge_base_id})
WHERE c.path IN $frontier AND NOT n.path IN $visited
RETURN DISTINCT n.path AS path, n.title AS title, n.type AS type
"""

EDGES_QUERY: LiteralString = """
MATCH (a:Concept {knowledge_base_id: $knowledge_base_id})-[:LINKS]->
      (b:Concept {knowledge_base_id: $knowledge_base_id})
WHERE a.path IN $node_paths AND b.path IN $node_paths
RETURN a.path AS source, b.path AS target
"""

CONCEPT_HASHES_QUERY: LiteralString = """
MATCH (c:Concept {knowledge_base_id: $knowledge_base_id})
RETURN c.path AS path, coalesce(c.content_hash, "") AS content_hash
"""

DELETE_KNOWLEDGE_BASE_QUERY: LiteralString = """
MATCH (c:Concept {knowledge_base_id: $knowledge_base_id})
DETACH DELETE c
"""

LIST_KNOWLEDGE_BASE_IDS_QUERY: LiteralString = """
MATCH (c:Concept)
RETURN DISTINCT c.knowledge_base_id AS knowledge_base_id
"""


def concept_rows(concepts: Sequence[ConceptDoc]) -> list[dict[str, str | None]]:
    return [
        {
            "path": concept.path,
            "title": concept.title,
            "concept_type": concept.concept_type,
            "status": concept.status,
            "trust_tier": concept.trust_tier,
            "stale_after": concept.stale_after.isoformat() if concept.stale_after else None,
            "content_hash": concept.content_hash,
        }
        for concept in concepts
    ]
