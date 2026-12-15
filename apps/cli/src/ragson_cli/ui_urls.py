from typing import Literal
from urllib.parse import quote, urlencode

ExperimentView = Literal["overview", "scoreboard", "latency", "categories", "questions"]
KnowledgeBaseTab = Literal["files", "indexes", "details"]
TestsetTab = Literal["cases", "generation", "experiments", "details"]
QueryParameters = dict[str, str | None]


class UiUrls:
    def __init__(self, *, web_url: str) -> None:
        self._web_url = web_url.rstrip("/")

    def experiments(self, *, knowledge_base_id: str | None = None) -> str:
        return self._url("/experiments", {"knowledgeBase": knowledge_base_id})

    def new_experiment(
        self,
        *,
        knowledge_base_id: str | None = None,
        testset_id: str | None = None,
        strategy: str | None = None,
    ) -> str:
        return self._url(
            "/experiments/new",
            {"knowledgeBaseId": knowledge_base_id, "testsetId": testset_id, "strategy": strategy},
        )

    def run_audit(self, experiment_id: str, case_id: str, contender_id: str) -> str:
        return self._url(
            f"/experiments/{_segment(experiment_id)}/cases/{_segment(case_id)}",
            {"contender": contender_id},
        )

    def experiment(
        self,
        experiment_id: str,
        *,
        view: ExperimentView = "overview",
        question: str | None = None,
        duel: tuple[str, str] | None = None,
    ) -> str:
        return self._url(
            f"/experiments/{_segment(experiment_id)}",
            {"view": view, "question": question, "duel": "~".join(duel) if duel else None},
        )

    def knowledge_bases(self) -> str:
        return self._url("/knowledge-bases", {})

    def knowledge_base(self, knowledge_base_id: str, *, tab: KnowledgeBaseTab = "files") -> str:
        return self._url(f"/knowledge-bases/{_segment(knowledge_base_id)}", {"tab": tab})

    def knowledge_base_draft(self, knowledge_base_id: str) -> str:
        return self._url("/knowledge-bases/new", {"knowledgeBaseId": knowledge_base_id})

    def knowledge_base_chunking(self, knowledge_base_id: str) -> str:
        return self._url(
            "/knowledge-bases/new", {"knowledgeBaseId": knowledge_base_id, "step": "chunking"}
        )

    def new_index(self, knowledge_base_id: str) -> str:
        return self._url("/knowledge-bases/new-index", {"knowledgeBaseId": knowledge_base_id})

    def entity_graph(
        self,
        knowledge_base_id: str,
        *,
        index_id: str,
        embedding_model: str,
        vector_store_connection_id: str,
    ) -> str:
        return self._url(
            "/knowledge-bases/entity-graph",
            {
                "knowledgeBaseId": knowledge_base_id,
                "indexId": index_id,
                "embeddingModel": embedding_model,
                "vectorStoreConnectionId": vector_store_connection_id,
            },
        )

    def testset(self, testset_id: str, *, tab: TestsetTab = "cases") -> str:
        return self._url(f"/testsets/{_segment(testset_id)}", {"tab": tab})

    def testset_generation(self, generation_id: str) -> str:
        return self._url("/testsets/generate", {"generationId": generation_id})

    def evaluator(self, evaluator_id: str) -> str:
        return self._url(f"/evals/{_segment(evaluator_id)}", {})

    def provider_connection(self, connection_id: str) -> str:
        return self._url(f"/providers/connections/{_segment(connection_id)}", {})

    def models(self) -> str:
        return self._url("/providers", {})

    def storage(self) -> str:
        return self._url("/infrastructure", {})

    def infrastructure_connection(self, connection_id: str) -> str:
        return self._url(f"/infrastructure/connections/{_segment(connection_id)}", {})

    def setup(self) -> str:
        return self._url("/setup", {})

    def sign_in(self) -> str:
        return self._url("/sign-in", {})

    def _url(self, path: str, parameters: QueryParameters) -> str:
        present = {name: given for name, given in parameters.items() if given is not None}
        query = f"?{urlencode(present)}" if present else ""
        return f"{self._web_url}{path}{query}"


def _segment(identifier: str) -> str:
    return quote(identifier, safe="")
