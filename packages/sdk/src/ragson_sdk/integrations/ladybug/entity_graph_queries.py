"""The entity graph queries of Ladybug: it needs one table per label and one key column per node."""

CREATE_ENTITY_GRAPH_TABLES = (
    "CREATE NODE TABLE IF NOT EXISTS Entity(id STRING PRIMARY KEY, graph_id STRING, name STRING)",
    "CREATE NODE TABLE IF NOT EXISTS Passage("
    "id STRING PRIMARY KEY, graph_id STRING, chunk_id STRING, concept_path STRING)",
    "CREATE REL TABLE IF NOT EXISTS MENTIONS(FROM Passage TO Entity)",
    "CREATE REL TABLE IF NOT EXISTS FACT("
    "FROM Entity TO Entity, fact_id STRING, predicate STRING, occurrences INT64)",
    "CREATE REL TABLE IF NOT EXISTS SIMILAR(FROM Entity TO Entity, score DOUBLE)",
)

WRITE_PASSAGES_QUERY = """
UNWIND $rows AS row
MERGE (p:Passage {id: row.id})
SET p.graph_id = $graph_id, p.chunk_id = row.chunk_id, p.concept_path = row.concept_path
"""

WRITE_ENTITIES_QUERY = """
UNWIND $rows AS row
MERGE (e:Entity {id: row.id})
SET e.graph_id = $graph_id, e.name = row.name
"""

WRITE_MENTIONS_QUERY = """
UNWIND $rows AS row
MATCH (p:Passage {id: row.chunk_key}), (e:Entity {id: row.entity_key})
CREATE (p)-[:MENTIONS]->(e)
"""

WRITE_FACTS_QUERY = """
UNWIND $rows AS row
MATCH (s:Entity {id: row.subject_key}), (o:Entity {id: row.object_key})
CREATE (s)-[:FACT {
    fact_id: row.fact_id, predicate: row.predicate, occurrences: row.occurrences
}]->(o)
"""

WRITE_SIMILAR_QUERY = """
UNWIND $rows AS row
MATCH (a:Entity {id: row.first_key}), (b:Entity {id: row.second_key})
CREATE (a)-[:SIMILAR {score: row.score}]->(b)
"""

READ_PASSAGES_QUERY = """
MATCH (p:Passage {graph_id: $graph_id}) RETURN p.chunk_id, p.concept_path ORDER BY p.chunk_id
"""

READ_MENTIONS_QUERY = """
MATCH (p:Passage {graph_id: $graph_id})-[:MENTIONS]->(e:Entity)
RETURN p.chunk_id, e.name ORDER BY p.chunk_id, e.name
"""

READ_FACTS_QUERY = """
MATCH (s:Entity {graph_id: $graph_id})-[f:FACT]->(o:Entity)
RETURN f.fact_id, s.name, f.predicate, o.name, f.occurrences ORDER BY f.fact_id
"""

READ_SIMILAR_QUERY = """
MATCH (a:Entity {graph_id: $graph_id})-[s:SIMILAR]->(b:Entity)
RETURN a.name, b.name, s.score ORDER BY a.name, b.name
"""

DELETE_ENTITIES_QUERY = "MATCH (e:Entity {graph_id: $graph_id}) DETACH DELETE e"
DELETE_PASSAGES_QUERY = "MATCH (p:Passage {graph_id: $graph_id}) DETACH DELETE p"
