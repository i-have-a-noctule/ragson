"""Write ragson_server's OpenAPI schema to stdout without starting the server."""

import json
import sys

from ragson_server.main import create_app

json.dump(create_app().openapi(), sys.stdout, indent=2, sort_keys=True)
sys.stdout.write("\n")
