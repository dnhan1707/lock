"""The web build of the app runs on another origin, so the browser asks permission first (CORS preflight)."""

import httpx


async def test_preflight_from_the_expo_web_dev_server_is_allowed(client: httpx.AsyncClient) -> None:
    resp = await client.options(
        "/auth/login",
        headers={
            "Origin": "http://localhost:8081",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,authorization",
        },
    )
    assert resp.status_code == 200
    assert resp.headers["access-control-allow-origin"] == "http://localhost:8081"


async def test_other_origins_are_not_allowed(client: httpx.AsyncClient) -> None:
    resp = await client.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in resp.headers


async def test_error_responses_also_carry_the_cors_header(client: httpx.AsyncClient) -> None:
    # Otherwise the browser hides the error body and the app cannot show the message.
    resp = await client.post("/auth/login", json={}, headers={"Origin": "http://localhost:8081"})
    assert resp.status_code == 422
    assert resp.headers["access-control-allow-origin"] == "http://localhost:8081"
