from ragson_agent.mcp.schemas.audit import (
    AuditDropApi,
    AuditPassageApi,
    AuditStageApi,
    AuditStageView,
    RunAuditApi,
    RunAuditView,
)

AUDIT_PASSAGE_CHARACTERS = 200
AUDIT_PROMPT_CHARACTERS = 4_000


def audit_stage_view(stage: AuditStageApi) -> AuditStageView:
    return AuditStageView(
        stage=stage.kind,
        step=stage.step,
        latency_ms=stage.latency_ms,
        search_queries=stage.search_queries,
        root_folders=stage.root_folders,
        passages=[_passage_line(passage) for passage in stage.passages],
        dropped=[_drop_line(drop) for drop in stage.dropped],
        tool_arguments=stage.tool_arguments,
        prompt=(
            None
            if stage.prompt is None
            else f"{stage.prompt.prompt_name} {stage.prompt.prompt_version}\n"
            f"{stage.prompt.data[:AUDIT_PROMPT_CHARACTERS]}"
        ),
        answer=stage.answer,
        note=stage.note,
    )


def run_audit_view(experiment_id: str, audit: RunAuditApi, *, ui_url: str) -> RunAuditView:
    return RunAuditView(
        experiment_id=experiment_id,
        case_id=audit.case_id,
        question=audit.question,
        expected_answer=audit.expected_answer,
        contender_id=audit.contender_id,
        contender_name=audit.contender_name,
        status=audit.status,
        error=audit.error,
        answer=audit.answer,
        correctness=audit.correctness,
        stages=[audit_stage_view(stage) for stage in audit.stages],
        ui_url=ui_url,
    )


def _score_text(score: float | None) -> str:
    return "n/a" if score is None else f"{score:.2f}"


def _passage_line(passage: AuditPassageApi) -> str:
    was = "new" if passage.previous_rank is None else f"was #{passage.previous_rank}"
    status = "kept" if passage.kept else "not kept"
    return (
        f"#{passage.rank} ({was}) {passage.concept_path} score {_score_text(passage.score)} "
        f"{status}: {passage.text[:AUDIT_PASSAGE_CHARACTERS]}"
    )


def _drop_line(drop: AuditDropApi) -> str:
    detail = f" ({drop.detail})" if drop.detail else ""
    return f"{drop.concept_path} {drop.reason} score {_score_text(drop.score)}{detail}"
