from collections.abc import Mapping
from types import MappingProxyType

from ragson_server.infrastructure.catalogs.schemas import (
    InfrastructureKind,
    InfrastructureType,
    InfrastructureTypeSpec,
)
from ragson_server.infrastructure.connections.embedded_folders import EMBEDDED_FOLDER_FIELD
from ragson_server.infrastructure.connections.errors import UnknownConnectionTypeError
from ragson_server.infrastructure.connections.schemas import (
    CredentialFieldKind,
    CredentialFieldSpec,
)

TEXT = CredentialFieldKind.TEXT
SECRET = CredentialFieldKind.SECRET
URL = CredentialFieldKind.URL
POSTGRES_URL_PLACEHOLDER = "postgresql://user:pass@localhost:5433/rag"


def _field(
    name: str,
    label: str,
    kind: CredentialFieldKind,
    *,
    required: bool,
    environment_variable: str | None,
    placeholder: str | None = None,
) -> CredentialFieldSpec:
    return CredentialFieldSpec(
        name=name,
        label=label,
        kind=kind,
        required=required,
        environment_variable=environment_variable,
        placeholder=placeholder,
    )


_ELASTICSEARCH_FIELDS = (
    _field(
        "url",
        "URL",
        URL,
        required=True,
        environment_variable="ELASTICSEARCH_URL",
        placeholder="http://localhost:9200",
    ),
    _field(
        "api_key", "API key", SECRET, required=False, environment_variable="ELASTICSEARCH_API_KEY"
    ),
    _field("user", "User", TEXT, required=False, environment_variable="ELASTICSEARCH_USER"),
    _field(
        "password",
        "Password",
        SECRET,
        required=False,
        environment_variable="ELASTICSEARCH_PASSWORD",
    ),
)

_OPENSEARCH_FIELDS = (
    _field(
        "url",
        "URL",
        URL,
        required=True,
        environment_variable="OPENSEARCH_URL",
        placeholder="http://localhost:9201",
    ),
    _field("user", "User", TEXT, required=False, environment_variable="OPENSEARCH_USER"),
    _field(
        "password",
        "Password",
        SECRET,
        required=False,
        environment_variable="OPENSEARCH_PASSWORD",
    ),
)

# The only environment connection of a kind becomes its default, so the URL of a search engine
# alone must not move BM25 away from SQLite FTS5.
_LEXICAL_STORE_CHOICE = "LEXICAL_STORE_CONNECTION_ID"

_INFRASTRUCTURE_SPECS = (
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.CHROMA,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="Chroma",
        credential_fields=(
            _field(
                "host",
                "Host",
                TEXT,
                required=True,
                environment_variable="CHROMA_HOST",
                placeholder="localhost",
            ),
            _field(
                "port",
                "Port",
                TEXT,
                required=False,
                environment_variable="CHROMA_PORT",
                placeholder="8010",
            ),
        ),
        environment_activation_variable_sets=(("CHROMA_HOST",),),
        documentation_url="https://docs.trychroma.com/",
        server_product="Chroma",
        minimum_server_version="1.0",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.QDRANT,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="Qdrant",
        credential_fields=(
            _field(
                "url",
                "URL",
                URL,
                required=True,
                environment_variable="QDRANT_URL",
                placeholder="http://localhost:6333",
            ),
            _field(
                "api_key", "API key", SECRET, required=False, environment_variable="QDRANT_API_KEY"
            ),
        ),
        environment_activation_variable_sets=(("QDRANT_URL",),),
        documentation_url="https://qdrant.tech/documentation/",
        server_product="Qdrant",
        minimum_server_version="1.18",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.PGVECTOR,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="pgvector",
        credential_fields=(
            _field(
                "database_url",
                "Database URL",
                SECRET,
                required=True,
                environment_variable="PGVECTOR_DATABASE_URL",
                placeholder=POSTGRES_URL_PLACEHOLDER,
            ),
        ),
        environment_activation_variable_sets=(("PGVECTOR_DATABASE_URL",),),
        documentation_url="https://github.com/pgvector/pgvector",
        server_product="PostgreSQL",
        minimum_server_version="13",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.WEAVIATE,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="Weaviate",
        credential_fields=(
            _field(
                "url",
                "URL",
                URL,
                required=True,
                environment_variable="WEAVIATE_URL",
                placeholder="http://localhost:8080",
            ),
            _field(
                "grpc_port",
                "gRPC port",
                TEXT,
                required=False,
                environment_variable="WEAVIATE_GRPC_PORT",
                placeholder="50051",
            ),
            _field(
                "api_key",
                "API key",
                SECRET,
                required=False,
                environment_variable="WEAVIATE_API_KEY",
            ),
        ),
        environment_activation_variable_sets=(("WEAVIATE_URL",),),
        documentation_url="https://docs.weaviate.io/weaviate",
        server_product="Weaviate",
        minimum_server_version="1.27",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.PINECONE,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="Pinecone",
        credential_fields=(
            _field(
                "api_key", "API key", SECRET, required=True, environment_variable="PINECONE_API_KEY"
            ),
            _field(
                "cloud",
                "Cloud",
                TEXT,
                required=False,
                environment_variable="PINECONE_CLOUD",
                placeholder="aws",
            ),
            _field(
                "region",
                "Region",
                TEXT,
                required=False,
                environment_variable="PINECONE_REGION",
                placeholder="us-east-1",
            ),
            _field(
                "index_prefix",
                "Index prefix",
                TEXT,
                required=False,
                environment_variable="PINECONE_INDEX_PREFIX",
                placeholder="rag",
            ),
        ),
        environment_activation_variable_sets=(("PINECONE_API_KEY",),),
        documentation_url="https://docs.pinecone.io/",
        server_product="Pinecone",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.ELASTICSEARCH,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="Elasticsearch",
        credential_fields=_ELASTICSEARCH_FIELDS,
        environment_activation_variable_sets=(("ELASTICSEARCH_URL",),),
        documentation_url="https://www.elastic.co/docs/solutions/search/vector",
        server_product="Elasticsearch",
        minimum_server_version="9.2",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.OPENSEARCH,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="OpenSearch",
        credential_fields=_OPENSEARCH_FIELDS,
        environment_activation_variable_sets=(("OPENSEARCH_URL",),),
        documentation_url="https://docs.opensearch.org/latest/vector-search/",
        server_product="OpenSearch",
        minimum_server_version="3.0",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.MILVUS,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="Milvus",
        credential_fields=(
            _field(
                "url",
                "URL",
                URL,
                required=True,
                # Not MILVUS_URI: pymilvus reads that variable itself when Python imports it.
                environment_variable="MILVUS_URL",
                placeholder="http://localhost:19530",
            ),
            _field("token", "Token", SECRET, required=False, environment_variable="MILVUS_TOKEN"),
        ),
        environment_activation_variable_sets=(("MILVUS_URL",),),
        documentation_url="https://milvus.io/docs",
        server_product="Milvus",
        minimum_server_version="3.0",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.LANCEDB,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="LanceDB",
        credential_fields=(
            _field(
                EMBEDDED_FOLDER_FIELD,
                "Folder",
                TEXT,
                required=True,
                environment_variable="LANCEDB_FOLDER",
                placeholder="lancedb",
            ),
        ),
        environment_activation_variable_sets=(("LANCEDB_FOLDER",),),
        documentation_url="https://docs.lancedb.com/",
        server_product="LanceDB",
        minimum_server_version="0.42",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.S3_VECTORS,
        kind=InfrastructureKind.VECTOR_STORE,
        display_name="AWS S3 Vectors",
        credential_fields=(
            _field(
                "bucket",
                "Vector bucket",
                TEXT,
                required=True,
                environment_variable="S3_VECTORS_BUCKET",
                placeholder="my-vector-bucket",
            ),
            _field(
                "aws_region_name",
                "Region",
                TEXT,
                required=True,
                environment_variable="AWS_REGION_NAME",
                placeholder="us-east-1",
            ),
            _field(
                "aws_access_key_id",
                "Access key id",
                SECRET,
                required=True,
                environment_variable="AWS_ACCESS_KEY_ID",
            ),
            _field(
                "aws_secret_access_key",
                "Secret access key",
                SECRET,
                required=True,
                environment_variable="AWS_SECRET_ACCESS_KEY",
            ),
            _field(
                "aws_session_token",
                "Session token",
                SECRET,
                required=False,
                environment_variable="AWS_SESSION_TOKEN",
            ),
        ),
        environment_activation_variable_sets=(
            (
                "S3_VECTORS_BUCKET",
                "AWS_REGION_NAME",
                "AWS_ACCESS_KEY_ID",
                "AWS_SECRET_ACCESS_KEY",
            ),
            ("S3_VECTORS_BUCKET", "AWS_REGION_NAME", "AWS_PROFILE"),
        ),
        documentation_url="https://docs.aws.amazon.com/AmazonS3/latest/userguide/s3-vectors.html",
        server_product="AWS S3 Vectors",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.SQLITE,
        kind=InfrastructureKind.DATABASE,
        display_name="SQLite",
        credential_fields=(
            _field(
                "path",
                "Path",
                TEXT,
                required=True,
                environment_variable=None,
                placeholder="./data/rag.sqlite3",
            ),
        ),
        environment_activation_variable_sets=(),
        documentation_url="https://www.sqlite.org/docs.html",
        server_product="SQLite",
        minimum_server_version="3.24",
        user_creatable=False,
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.POSTGRES,
        kind=InfrastructureKind.DATABASE,
        display_name="PostgreSQL",
        credential_fields=(
            _field(
                "database_url",
                "Database URL",
                SECRET,
                required=True,
                environment_variable="POSTGRES_DATABASE_URL",
                placeholder=POSTGRES_URL_PLACEHOLDER,
            ),
        ),
        environment_activation_variable_sets=(("POSTGRES_DATABASE_URL",),),
        documentation_url="https://www.postgresql.org/docs/",
        server_product="PostgreSQL",
        minimum_server_version="10",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.MEMGRAPH,
        kind=InfrastructureKind.GRAPH_STORE,
        display_name="Memgraph",
        credential_fields=(
            _field(
                "uri",
                "URI",
                TEXT,
                required=True,
                environment_variable="MEMGRAPH_URI",
                placeholder="bolt://localhost:7687",
            ),
            _field("user", "User", TEXT, required=False, environment_variable="MEMGRAPH_USER"),
            _field(
                "password",
                "Password",
                SECRET,
                required=False,
                environment_variable="MEMGRAPH_PASSWORD",
            ),
        ),
        environment_activation_variable_sets=(("MEMGRAPH_URI",),),
        documentation_url="https://memgraph.com/docs",
        server_product="Memgraph",
        minimum_server_version="2.16",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.NEO4J,
        kind=InfrastructureKind.GRAPH_STORE,
        display_name="Neo4j",
        credential_fields=(
            _field(
                "uri",
                "URI",
                TEXT,
                required=True,
                environment_variable="NEO4J_URI",
                placeholder="bolt://localhost:7687",
            ),
            _field(
                "user",
                "User",
                TEXT,
                required=False,
                environment_variable="NEO4J_USER",
                placeholder="neo4j",
            ),
            _field(
                "password", "Password", SECRET, required=True, environment_variable="NEO4J_PASSWORD"
            ),
            _field(
                "database", "Database", TEXT, required=False, environment_variable="NEO4J_DATABASE"
            ),
        ),
        environment_activation_variable_sets=(("NEO4J_URI", "NEO4J_PASSWORD"),),
        documentation_url="https://neo4j.com/docs/",
        server_product="Neo4j",
        minimum_server_version="4.4",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.FALKORDB,
        kind=InfrastructureKind.GRAPH_STORE,
        display_name="FalkorDB",
        credential_fields=(
            _field(
                "uri",
                "URI",
                TEXT,
                required=True,
                environment_variable="FALKORDB_URI",
                placeholder="falkor://localhost:6380",
            ),
            _field("user", "User", TEXT, required=False, environment_variable="FALKORDB_USER"),
            _field(
                "password",
                "Password",
                SECRET,
                required=False,
                environment_variable="FALKORDB_PASSWORD",
            ),
        ),
        environment_activation_variable_sets=(("FALKORDB_URI",),),
        documentation_url="https://docs.falkordb.com/",
        server_product="FalkorDB",
        # The first release line with the AGPL-3.0 option: the 4.x servers are SSPL only.
        minimum_server_version="6.2",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.LADYBUG,
        kind=InfrastructureKind.GRAPH_STORE,
        display_name="LadybugDB",
        credential_fields=(
            _field(
                EMBEDDED_FOLDER_FIELD,
                "Folder",
                TEXT,
                required=True,
                environment_variable="LADYBUG_FOLDER",
                placeholder="ladybug",
            ),
        ),
        environment_activation_variable_sets=(("LADYBUG_FOLDER",),),
        documentation_url="https://docs.ladybugdb.com/",
        server_product="LadybugDB",
        minimum_server_version="0.23",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.SQLITE_FTS5,
        kind=InfrastructureKind.LEXICAL_STORE,
        display_name="SQLite FTS5",
        credential_fields=(
            _field(
                "path",
                "Path",
                TEXT,
                required=True,
                environment_variable=None,
                placeholder="./data/lexical.sqlite3",
            ),
        ),
        environment_activation_variable_sets=(),
        documentation_url="https://www.sqlite.org/fts5.html",
        server_product="SQLite FTS5",
        minimum_server_version="3.27",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.ELASTICSEARCH_BM25,
        kind=InfrastructureKind.LEXICAL_STORE,
        display_name="Elasticsearch BM25",
        credential_fields=_ELASTICSEARCH_FIELDS,
        environment_activation_variable_sets=(("ELASTICSEARCH_URL", _LEXICAL_STORE_CHOICE),),
        documentation_url="https://www.elastic.co/docs/solutions/search/full-text",
        server_product="Elasticsearch",
        minimum_server_version="9.2",
    ),
    InfrastructureTypeSpec(
        infrastructure_type=InfrastructureType.OPENSEARCH_BM25,
        kind=InfrastructureKind.LEXICAL_STORE,
        display_name="OpenSearch BM25",
        credential_fields=_OPENSEARCH_FIELDS,
        environment_activation_variable_sets=(("OPENSEARCH_URL", _LEXICAL_STORE_CHOICE),),
        documentation_url="https://docs.opensearch.org/latest/search-plugins/",
        server_product="OpenSearch",
        minimum_server_version="3.0",
    ),
)

INFRASTRUCTURE_CATALOG: Mapping[InfrastructureType, InfrastructureTypeSpec] = MappingProxyType(
    {spec.infrastructure_type: spec for spec in _INFRASTRUCTURE_SPECS}
)


def infrastructure_type_spec(infrastructure_type: str) -> InfrastructureTypeSpec:
    try:
        return INFRASTRUCTURE_CATALOG[InfrastructureType(infrastructure_type)]
    except ValueError:
        raise UnknownConnectionTypeError(connection_type=infrastructure_type) from None
