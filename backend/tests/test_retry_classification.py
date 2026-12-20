from app.services.publishers.base import PermanentPublishError, TransientPublishError, classify_http


def test_classification():
    assert isinstance(classify_http(429, "slow down", 7), TransientPublishError)
    assert classify_http(429, "x", 7).retry_after == 7
    assert isinstance(classify_http(503, "x"), TransientPublishError)
    for code in (400, 401, 403, 404):
        assert isinstance(classify_http(code, "x"), PermanentPublishError)


def test_timeout_after_send_is_never_auto_retried():
    import httpx
    from app.services.publishers.base import PublishError, UnknownOutcomeError, network_error
    assert isinstance(network_error(httpx.ConnectError("x")), TransientPublishError)
    err = network_error(httpx.ReadTimeout("x"))
    assert isinstance(err, UnknownOutcomeError) and not isinstance(err, PublishError)


def test_email_idempotency_key_is_stable_across_attempts():
    from app.services.publishers.email import idempotency_key
    post = {"id": "abc", "subject": "s", "body": "b", "attempts": 1}
    assert idempotency_key(post, 0) == idempotency_key({**post, "attempts": 3}, 0)
    assert idempotency_key(post, 0) != idempotency_key({**post, "body": "edited"}, 0)
    assert idempotency_key(post, 0) != idempotency_key(post, 1)
