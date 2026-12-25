import importlib
import threading
import time

from ragson_sdk.core.lazy_loading import LOCAL_MODEL_IMPORT_LOCK
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

HEAVY_MODULES = ("lettucedetect.models.inference", "sentence_transformers")
WARM_UP_THREAD_NAME = "heavy-import-warm-up"
SHARED_NUMERIC_PACKAGE = "numpy"


def import_shared_numeric_package() -> None:
    # numpy breaks with RecursionError when two threads start its import at once: a local model
    # (through torch) and the first request that builds the Chroma client. One import here first.
    importlib.import_module(SHARED_NUMERIC_PACKAGE)


def warm_up_heavy_imports() -> None:
    """Pays the torch and transformers imports at boot, not in the first experiment.

    Model weights stay lazy: they load on first use, so an idle server keeps its memory.
    """
    started_at = time.perf_counter()
    for module_name in HEAVY_MODULES:
        try:
            with LOCAL_MODEL_IMPORT_LOCK:
                importlib.import_module(module_name)
        except (ImportError, OSError, RuntimeError) as error:
            logger.warning("heavy_import_skipped", library=module_name, error=str(error))
    logger.info("heavy_imports_warmed", seconds=round(time.perf_counter() - started_at, 2))


def start_heavy_import_warm_up() -> None:
    threading.Thread(target=warm_up_heavy_imports, name=WARM_UP_THREAD_NAME, daemon=True).start()
