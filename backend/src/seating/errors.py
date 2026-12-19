"""Domain errors for the seating package."""


class ValidationError(Exception):
    """A user-facing validation failure with a stable error code."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(code, message)
        self.code = code
        self.message = message

    def __str__(self) -> str:
        return f"{self.code}: {self.message}"
