"""Every error, whoever raises it, uses the {code, message, details} shape."""

import httpx


async def test_unknown_route(client: httpx.AsyncClient) -> None:
    resp = await client.get("/does-not-exist")
    assert resp.status_code == 404
    assert resp.json() == {"code": "NOT_FOUND", "message": "Not Found", "details": None}


async def test_wrong_method(client: httpx.AsyncClient) -> None:
    resp = await client.get("/auth/login")
    assert resp.status_code == 405
    assert resp.json()["code"] == "METHOD_NOT_ALLOWED"


async def test_invalid_json_body(client: httpx.AsyncClient) -> None:
    resp = await client.post("/auth/login", content=b"{not json", headers={"Content-Type": "application/json"})
    assert resp.status_code == 422
    assert resp.json()["code"] == "VALIDATION_ERROR"


async def test_health(client: httpx.AsyncClient) -> None:
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "database": "ok"}
