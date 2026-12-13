import pytest

from app.core.errors import AppError
from app.core.phone import normalize_phone


@pytest.mark.parametrize(
    "raw",
    ["(415) 555-0100", "415-555-0100", "4155550100", "+1 415 555 0100", "+14155550100", "  +1 (415) 555.0100  "],
)
def test_us_formats_normalize_to_same_e164(raw: str) -> None:
    assert normalize_phone(raw, "US") == "+14155550100"


def test_plus_prefix_ignores_region() -> None:
    assert normalize_phone("+84 912 345 678", "US") == "+84912345678"


def test_region_is_used_without_plus() -> None:
    assert normalize_phone("0912 345 678", "VN") == "+84912345678"


@pytest.mark.parametrize("raw", ["", "abc", "12345", "+1 415 555", "+999 123 456 7890"])
def test_invalid_numbers_raise_invalid_phone(raw: str) -> None:
    with pytest.raises(AppError) as exc:
        normalize_phone(raw, "US")
    assert exc.value.status_code == 422
    assert exc.value.code == "INVALID_PHONE"
