from ragson_agent.ui_urls import UiUrls

urls = UiUrls(web_url="http://localhost:8080/")


def test_screens_get_their_route_and_search_params():
    assert urls.experiment("e1", view="overview") == (
        "http://localhost:8080/experiments/e1?view=overview"
    )
    assert urls.experiment("e1", view="overview", duel=("a", "b")) == (
        "http://localhost:8080/experiments/e1?view=overview&duel=a~b"
    )
    assert urls.knowledge_base_chunking("docs") == (
        "http://localhost:8080/knowledge-bases/new?knowledgeBaseId=docs&step=chunking"
    )
    assert urls.experiments() == "http://localhost:8080/experiments"


def test_identifiers_are_encoded_and_never_join_the_path():
    assert urls.testset("a/b c", tab="details") == (
        "http://localhost:8080/testsets/a%2Fb%20c?tab=details"
    )
    assert urls.new_provider_connection(provider_type="open ai&x") == (
        "http://localhost:8080/providers/connections/new?providerType=open+ai%26x"
    )
