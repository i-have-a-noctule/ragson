class UnknownPreviewDocumentError(LookupError):
    def __init__(self, concept_path: str) -> None:
        super().__init__(f"The knowledge base has no document at {concept_path}.")
        self.concept_path = concept_path
