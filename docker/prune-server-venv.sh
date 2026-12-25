#!/bin/sh
# Removes the installed files that the server never loads. docker/check_server_image.py proves it.
set -eu

cd "$1"/lib/python*/site-packages

# Test suites of the libraries. torch.testing and numpy.testing stay: they are public modules.
find . -type d -name tests -prune -exec rm -rf {} +
rm -rf torch/test

# C++ headers and test binaries of torch. Its shared memory manager stays.
rm -rf torch/include
find torch/bin -type f ! -name torch_shm_manager -delete

# The admin website of the LiteLLM proxy, which Ragson does not run.
rm -rf litellm/proxy/_experimental/out

# Ragson uses only the HTTP client of Chroma. These serve its embedded and server modes.
rm -rf chromadb_rust_bindings onnxruntime onnxruntime-*.dist-info kubernetes kubernetes-*.dist-info
