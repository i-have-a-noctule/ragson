from ragson_server.infrastructure.catalogs.schemas import LocalModelHardware

GPU_RECOMMENDED_PARAMETER_COUNT = 300_000_000
FP32_BYTES_PER_PARAMETER = 4
BYTES_PER_MEGABYTE = 1_000_000
# Peak activations at batch 32 x 512 tokens, calibrated against the curated catalog.
ACTIVATION_MEMORY_FACTOR = 1.45
RUNTIME_MEMORY_MEGABYTES = 512


def local_model_hardware(
    *, parameter_count: int, estimated_memory_megabytes: int
) -> LocalModelHardware:
    needs_gpu = parameter_count >= GPU_RECOMMENDED_PARAMETER_COUNT
    return LocalModelHardware(
        parameter_count=parameter_count,
        estimated_memory_megabytes=estimated_memory_megabytes,
        accelerator="gpu_recommended" if needs_gpu else "cpu_ok",
    )


def estimate_local_model_hardware(parameter_count: int | None) -> LocalModelHardware | None:
    if parameter_count is None:
        return None
    weight_megabytes = parameter_count * FP32_BYTES_PER_PARAMETER / BYTES_PER_MEGABYTE
    estimated_memory_megabytes = round(
        weight_megabytes * ACTIVATION_MEMORY_FACTOR + RUNTIME_MEMORY_MEGABYTES
    )
    return local_model_hardware(
        parameter_count=parameter_count, estimated_memory_megabytes=estimated_memory_megabytes
    )
