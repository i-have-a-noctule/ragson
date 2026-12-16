from pydantic import BaseModel, ConfigDict


class ParserAnswer(BaseModel):
    """A part of a vendor answer. A field that the vendor adds later is ignored."""

    model_config = ConfigDict(frozen=True, extra="ignore")
