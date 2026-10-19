from pathlib import Path


def available_knowledge_bases(knowledge_bases_directory: Path) -> list[str]:
    if not knowledge_bases_directory.is_dir():
        return []
    return sorted(
        path.name
        for path in knowledge_bases_directory.iterdir()
        if path.is_dir() and not path.name.startswith(".")
    )
