"""Shared publisher types and helpers: the result object, error classes, and HTTP error classification."""
from __future__ import annotations

from dataclasses import dataclass, field


def has_image(post: dict) -> bool:
    """True when the post carries a picture that should be published with it."""
    return bool(post.get("image_url")) and post.get("image_mode") in ("generate", "upload", "infographic")


@dataclass
class PublishResult:
    external_id: str | None = None
    http_status: int | None = None
    response: dict = field(default_factory=dict)


class PublishError(Exception):
    """Base for publish failures. `transient` decides whether the worker retries."""
    transient = False

    def __init__(self, message: str, http_status: int | None = None, retry_after: float | None = None):
        super().__init__(message)
        self.http_status = http_status
        self.retry_after = retry_after


class TransientPublishError(PublishError):
    transient = True


class PermanentPublishError(PublishError):
    transient = False


class UnknownOutcomeError(Exception):
    """The provider may have received the request. Never auto-retried (worker sends it to needs_review).
    Deliberately not a PublishError."""


def network_error(e: Exception) -> Exception:
    """Only a failure to connect proves nothing was sent; anything later is ambiguous."""
    import httpx
    if isinstance(e, (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout)):
        return TransientPublishError(f"could not connect: {type(e).__name__}")
    return UnknownOutcomeError(f"no reply after sending ({type(e).__name__}); check before retrying")


def classify_http(status: int, message: str, retry_after: float | None = None) -> PublishError:
    """429 and 5xx are worth retrying; 4xx (revoked token, bad chat, bad content) are not."""
    if status == 429 or status >= 500:
        return TransientPublishError(message, status, retry_after)
    return PermanentPublishError(message, status)


class Publisher:
    def publish(self, post: dict) -> PublishResult:  # pragma: no cover - interface
        raise NotImplementedError
