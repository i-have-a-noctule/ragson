PASSAGE_OPENING_TAG = "<passage>"
PASSAGE_CLOSING_TAG = "</passage>"
ESCAPED_PASSAGE_CLOSING_TAG = "<\\/passage>"


def passage_block(heading: str, text: str) -> str:
    """A passage is data from a document, so its text can never close its own block."""
    body = text.replace(PASSAGE_CLOSING_TAG, ESCAPED_PASSAGE_CLOSING_TAG)
    return f"{heading}\n{PASSAGE_OPENING_TAG}\n{body}\n{PASSAGE_CLOSING_TAG}"
