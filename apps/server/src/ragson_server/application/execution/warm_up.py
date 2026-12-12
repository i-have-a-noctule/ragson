import importlib
import importlib.util
import threading
import time
from collections.abc import Callable

from ragson_sdk.evaluation.base import HallucinationDetector
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

SENTENCE_TRANSFORMERS_PACKAGE = "sentence_transformers"
SENTENCE_TRANSFORMERS_MODULES = (
    "ragson_sdk.integrations.sentence_transformers.embedding_model",
    "ragson_sdk.integrations.sentence_transformers.cross_encoder_reranker",
)
WARM_UP_THREAD_NAME = "heavy-import-warm-up"
SHARED_NUMERIC_PACKAGE = "numpy"


def warm_up_heavy_imports(
    build_hallucination_detector: Callable[[], HallucinationDetector],
) -> None:
    """Pays the torch and transformers imports at boot, not in the first experiment request.

    Model weights stay lazy: they load on first use, so an idle server keeps its memory.
    """
    started_at = time.perf_counter()
    try:
        build_hallucination_detector()
    except (ImportError, OSError, RuntimeError) as error:
        logger.warning("heavy_import_skipped", library="lettucedetect", error=str(error))
    if importlib.util.find_spec(SENTENCE_TRANSFORMERS_PACKAGE) is None:
        logger.warning("heavy_import_skipped", library=SENTENCE_TRANSFORMERS_PACKAGE)
    else:
        for module_name in SENTENCE_TRANSFORMERS_MODULES:
            importlib.import_module(module_name)
    logger.info("heavy_imports_warmed", seconds=round(time.perf_counter() - started_at, 2))


def start_heavy_import_warm_up(
    build_hallucination_detector: Callable[[], HallucinationDetector],
) -> None:
    # numpy breaks with RecursionError when two threads start its import at once: the warm-up
    # (through torch) and the first request that builds the Chroma client. One import here first.
    importlib.import_module(SHARED_NUMERIC_PACKAGE)
    threading.Thread(
        target=warm_up_heavy_imports,
        args=(build_hallucination_detector,),
        name=WARM_UP_THREAD_NAME,
        daemon=True,
    ).start()
