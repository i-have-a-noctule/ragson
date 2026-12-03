from threading import Lock

# PyTorch's MPS backend drives every model through one process-wide command stream, and two
# threads using it at once abort or hang the process, even with separate model instances.
TORCH_DEVICE_LOCK = Lock()
