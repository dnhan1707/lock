import phonenumbers

from app.core.errors import AppError


def normalize_phone(raw: str, region: str) -> str:
    """Return the number in E.164 (+14155550100), so every way of typing it maps to one account.

    `region` (ISO country code, for example "US") is only used when the number has no "+country code".
    """
    try:
        number = phonenumbers.parse(raw, region)
    except phonenumbers.NumberParseException as exc:
        raise AppError(422, "INVALID_PHONE", "This is not a valid phone number.") from exc
    if not phonenumbers.is_valid_number(number):
        raise AppError(422, "INVALID_PHONE", "This is not a valid phone number.")
    return phonenumbers.format_number(number, phonenumbers.PhoneNumberFormat.E164)
