"""The move of the saved work from SQLite to Postgres.

Catches:
- a test set, an experiment or an answer that the copy loses
- a switch that a restart forgets, so the new work goes back to the old database
"""

from collections.abc import Callable

from ragson_testkit.server import RunningServer
from ragson_testkit.waiting import wait_until


async def test_the_saved_work_moves_to_postgres_and_stays_there(
    start_server: Callable[..., RunningServer],
    postgres_database_url: str,
    unique_name: Callable[[str], str],
):
    server = start_server({})
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    server.build_index(knowledge_base_id)
    testset_id = server.create_testset(
        knowledge_base_id,
        [{"question": "How long does a refund take?", "expected_answer": "Five days."}],
    )
    before = server.run_experiment(
        knowledge_base=knowledge_base_id, testset=testset_id, contenders={"only": "careful"}
    )
    path = f"/experiments/{before['experiment_id']}"
    database = server.client.post(
        "/infrastructure/connections",
        json={
            "infrastructure_type": "postgres",
            "display_name": "Team database",
            "secrets": {"database_url": postgres_database_url},
        },
    )
    connection_id = database.raise_for_status().json()["connection_id"]

    async def is_copied() -> bool:
        copy = server.client.get("/infrastructure/database-copy").json()
        return copy is not None and copy["state"] != "running"

    server.client.put(
        "/infrastructure/defaults",
        json={"active": {"database": connection_id}, "copy_database_data": True},
    ).raise_for_status()
    await wait_until(is_copied, waits_for="the copy of the database")
    server.restart()

    copy_after_restart = server.client.get("/infrastructure/defaults").json()
    assert copy_after_restart["active"]["database"] == connection_id
    assert server.client.get(path).json()["cases"] == before["cases"]
    assert server.client.get(path).json()["scorecards"] == before["scorecards"]
    assert server.client.get(f"/testsets/{testset_id}").status_code == 200
