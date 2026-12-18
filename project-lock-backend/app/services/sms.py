"""Sending codes to phones. The only place that will talk to an SMS provider.

Version 3 has no real SMS: every code is settings.verification_fixed_code and nothing is sent.
Real SMS (planned: Bird) replaces `new_code` with a random 6-digit code and `send_code` with a call to the
provider. Nothing else in the app has to change.
"""

import logging

from app.core.config import settings
from app.core.errors import AppError

log = logging.getLogger(__name__)


def new_code() -> str:
    if settings.verification_fixed_code is None:
        raise AppError(503, "VERIFICATION_UNAVAILABLE", "Codes can't be sent right now. Try again later.")
    return settings.verification_fixed_code


async def send_code(phone: str, code: str) -> None:
    # Never log the code itself: once codes are real, logs must not be a way to read them.
    log.info("Code for the number ending in %s not sent: real SMS is not set up yet (fixed code in use).", phone[-2:])
