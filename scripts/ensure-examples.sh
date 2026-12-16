#!/usr/bin/env bash
set -euo pipefail

EXAMPLES_DIRECTORY=examples/knowledge_bases
EXAMPLE_UPLOADS_DIRECTORY=examples/knowledge_base_uploads
KNOWLEDGE_BASES_DIRECTORY=data/knowledge_bases
UPLOADS_DIRECTORY=data/knowledge_base_uploads
# Written after the first copy, so a demo the user deletes in the console stays deleted.
MARKER_FILE=data/.examples-copied

[ -f "$MARKER_FILE" ] && exit 0

mkdir -p "$KNOWLEDGE_BASES_DIRECTORY" "$UPLOADS_DIRECTORY"
for example in "$EXAMPLES_DIRECTORY"/*/; do
	name=$(basename "$example")
	if [ ! -e "$KNOWLEDGE_BASES_DIRECTORY/$name" ]; then
		cp -R "$example" "$KNOWLEDGE_BASES_DIRECTORY/$name"
		# The upload manifest marks the copy as a preloaded knowledge base the user can rename and delete.
		if [ -d "$EXAMPLE_UPLOADS_DIRECTORY/$name" ] && [ ! -e "$UPLOADS_DIRECTORY/$name" ]; then
			cp -R "$EXAMPLE_UPLOADS_DIRECTORY/$name" "$UPLOADS_DIRECTORY/$name"
		fi
		printf 'Copied the example knowledge base %s to %s.\n' "$name" "$KNOWLEDGE_BASES_DIRECTORY"
	fi
done
touch "$MARKER_FILE"
