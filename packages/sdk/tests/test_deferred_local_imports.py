import subprocess
import sys

BUILD_THE_LOCAL_MODELS = """
import asyncio
import sys

from ragson_sdk.integrations.lettucedetect.hallucination_detector import (
    LettuceDetectHallucinationDetector,
)
from ragson_sdk.integrations.sentence_transformers.cross_encoder_reranker import (
    CrossEncoderReranker,
)
from ragson_sdk.integrations.sentence_transformers.embedding_model import (
    SentenceTransformersEmbeddingModel,
)

MISSING_FOLDER = "/a/folder/that/does/not/exist"
detector = LettuceDetectHallucinationDetector(model_name=MISSING_FOLDER)
reranker = CrossEncoderReranker(model_name=MISSING_FOLDER)
embedder = SentenceTransformersEmbeddingModel(model_name=MISSING_FOLDER, batch_size=1)
"""

PRINT_LOADED_LIBRARIES = """
print(sorted({"torch", "transformers"} & sys.modules.keys()))
"""

LOAD_TWO_MODELS_AT_ONCE = """
async def load_both():
    failures = await asyncio.gather(
        detector.warm_up(), embedder.warm_up(), return_exceptions=True
    )
    print([type(failure).__name__ for failure in failures if "import" in str(failure)])

asyncio.run(load_both())
"""


def output_of(script: str) -> str:
    # A new process, because another test may have imported torch already.
    finished = subprocess.run(
        [sys.executable, "-c", script], capture_output=True, text=True, check=True
    )
    return finished.stdout.splitlines()[-1]


def test_a_local_model_that_never_runs_does_not_import_torch():
    assert output_of(BUILD_THE_LOCAL_MODELS + PRINT_LOADED_LIBRARIES) == "[]"


def test_two_local_models_that_load_at_once_both_import_their_library():
    assert output_of(BUILD_THE_LOCAL_MODELS + LOAD_TWO_MODELS_AT_ONCE) == "[]"
