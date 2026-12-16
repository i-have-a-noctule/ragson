#!/usr/bin/env bash
set -euo pipefail

EXAMPLES_DIRECTORY=examples/knowledge_bases
EXAMPLE_UPLOADS_DIRECTORY=examples/knowledge_base_uploads
KNOWLEDGE_BASES_DIRECTORY=data/knowledge_bases
UPLOADS_DIRECTORY=data/knowledge_base_uploads
# One line per example already copied, so a demo the user deletes in the console stays deleted,
# while an example that a newer version ships is still copied once.
MARKER_FILE=data/.examples-copied

mkdir -p "$KNOWLEDGE_BASES_DIRECTORY" "$UPLOADS_DIRECTORY"
touch "$MARKER_FILE"
for example in "$EXAMPLES_DIRECTORY"/*/; do
	name=$(basename "$example")
	grep -qxF "$name" "$MARKER_FILE" && continue
	if [ ! -e "$KNOWLEDGE_BASES_DIRECTORY/$name" ]; then
		cp -R "$example" "$KNOWLEDGE_BASES_DIRECTORY/$name"
		# The upload manifest marks the copy as a preloaded knowledge base the user can rename and delete.
		if [ -d "$EXAMPLE_UPLOADS_DIRECTORY/$name" ] && [ ! -e "$UPLOADS_DIRECTORY/$name" ]; then
			cp -R "$EXAMPLE_UPLOADS_DIRECTORY/$name" "$UPLOADS_DIRECTORY/$name"
		fi
		printf 'Copied the example knowledge base %s to %s.\n' "$name" "$KNOWLEDGE_BASES_DIRECTORY"
	fi
	printf '%s\n' "$name" >>"$MARKER_FILE"
done
