PSYCOPG_SCHEME = "postgresql+psycopg://"
POSTGRES_SCHEMES = ("postgresql://", "postgres://")


def psycopg_url(database_url: str) -> str:
    for scheme in POSTGRES_SCHEMES:
        if database_url.startswith(scheme):
            return f"{PSYCOPG_SCHEME}{database_url.removeprefix(scheme)}"
    return database_url
