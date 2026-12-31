import logging
from typing import Literal

import structlog

Environment = Literal["development", "production"]

SHARED_PROCESSORS = [
    structlog.contextvars.merge_contextvars,
    structlog.stdlib.add_log_level,
    structlog.stdlib.add_logger_name,
    structlog.processors.TimeStamper(fmt="iso", utc=True),
    structlog.processors.StackInfoRenderer(),
    structlog.processors.format_exc_info,
]
# These clients log every request at INFO, which is several lines per search.
REQUEST_LOGGERS = ("elastic_transport", "opensearch")
ACCESS_LOGGER = "uvicorn.access"
CHATGPT_CALLBACK_PATH = "/providers/chatgpt-plan/callback"


def without_sign_in_code(record: logging.LogRecord) -> bool:
    """Cuts the query of a ChatGPT return from the access log, because it holds a one-time code."""
    if isinstance(record.args, tuple):
        record.args = tuple(
            CHATGPT_CALLBACK_PATH
            if isinstance(value, str) and value.startswith(CHATGPT_CALLBACK_PATH)
            else value
            for value in record.args
        )
    return True


def configure_logging(environment: Environment) -> None:
    renderer = (
        structlog.processors.JSONRenderer()
        if environment == "production"
        else structlog.dev.ConsoleRenderer()
    )
    structlog.configure(
        processors=[*SHARED_PROCESSORS, structlog.stdlib.ProcessorFormatter.wrap_for_formatter],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )
    formatter = structlog.stdlib.ProcessorFormatter(
        foreign_pre_chain=SHARED_PROCESSORS,
        processors=[structlog.stdlib.ProcessorFormatter.remove_processors_meta, renderer],
    )
    handler = logging.StreamHandler()
    handler.setFormatter(formatter)
    root_logger = logging.getLogger()
    root_logger.handlers = [handler]
    root_logger.setLevel(logging.INFO)
    logging.getLogger(ACCESS_LOGGER).addFilter(without_sign_in_code)
    for logger_name in REQUEST_LOGGERS:
        logging.getLogger(logger_name).setLevel(logging.WARNING)


def get_logger(name: str) -> structlog.stdlib.BoundLogger:
    return structlog.get_logger(name)
