import subprocess
import sys

TORCH_LOADING_MODULES = ("torch", "sentence_transformers", "lettucedetect")
LOADED_MODULES_PROBE = (
    "import sys, ragson_server.main; "
    f"print(','.join(module for module in {TORCH_LOADING_MODULES!r} if module in sys.modules))"
)


async def test_importing_the_server_loads_no_torch_dependent_module():
    probe = subprocess.run(
        [sys.executable, "-c", LOADED_MODULES_PROBE], capture_output=True, text=True, check=True
    )

    assert probe.stdout.strip() == ""
