#!/usr/bin/env bash
set -euo pipefail

EXAMPLES_DIRECTORY=examples/knowledge_bases
KNOWLEDGE_BASES_DIRECTORY=data/knowledge_bases
# Written after the first copy, so a demo the user deletes in the console stays deleted.
MARKER_FILE=data/.examples-copied

[ -f "$MARKER_FILE" ] && exit 0

mkdir -p "$KNOWLEDGE_BASES_DIRECTORY"
for example in "$EXAMPLES_DIRECTORY"/*/; do
	name=$(basename "$example")
	if [ ! -e "$KNOWLEDGE_BASES_DIRECTORY/$name" ]; then
		cp -R "$example" "$KNOWLEDGE_BASES_DIRECTORY/$name"
		printf 'Copied the example knowledge base %s to %s.\n' "$name" "$KNOWLEDGE_BASES_DIRECTORY"
	fi
done
touch "$MARKER_FILE"
