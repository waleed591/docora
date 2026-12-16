import logging
from typing import Any

import httpx

logger = logging.getLogger("docora.mail")
BREVO_URL = "https://api.brevo.com/v3/smtp/email"


class MailError(Exception):
    pass


def mail_enabled(settings: Any) -> bool:
    return bool(getattr(settings, "brevo_api_key", None)) and bool(getattr(settings, "mail_from_email", ""))


def send_email(settings: Any, to: str, subject: str, text: str, html: str) -> None:
    """Sends one email through Brevo. Raises MailError without ever including the key or the message."""
    payload = {
        "sender": {"name": str(getattr(settings, "mail_from_name", "") or "Docora"), "email": settings.mail_from_email},
        "to": [{"email": to}],
        "subject": subject,
        "textContent": text,
        "htmlContent": html,
    }
    try:
        response = httpx.post(
            BREVO_URL,
            headers={"api-key": settings.brevo_api_key, "accept": "application/json", "content-type": "application/json"},
            json=payload,
            timeout=10,
        )
    except httpx.HTTPError as exc:
        raise MailError(type(exc).__name__) from exc
    if response.status_code >= 300:
        raise MailError(f"Brevo answered {response.status_code}")


def send_safely(settings: Any, to: str, subject: str, text: str, html: str) -> None:
    """For background use: a failed email is logged and nothing else."""
    try:
        send_email(settings, to, subject, text, html)
    except MailError as exc:
        logger.error("An email could not be sent: %s", exc)


def _wrap(settings: Any, heading: str, intro: str, link: str, outro: str) -> tuple[str, str]:
    name = str(getattr(settings, "mail_from_name", "") or "Docora")
    text = f"{heading}\n\n{intro}\n\n{link}\n\n{outro}\n\n{name}"
    html = (
        f"<p><strong>{heading}</strong></p><p>{intro}</p>"
        f'<p><a href="{link}">{link}</a></p><p>{outro}</p><p>{name}</p>'
    )
    return text, html


def verification_message(settings: Any, link: str) -> tuple[str, str, str]:
    text, html = _wrap(
        settings,
        "Confirm your email address",
        "Open this link to confirm your email address. It works once and expires in 24 hours.",
        link,
        "If you didn't create an account, you can ignore this email.",
    )
    return "Confirm your email address", text, html


def reset_message(settings: Any, link: str) -> tuple[str, str, str]:
    text, html = _wrap(
        settings,
        "Reset your password",
        "Open this link to choose a new password. It works once and expires in 1 hour. Resetting signs you out everywhere.",
        link,
        "If you didn't ask for this, ignore this email. Your password stays as it is.",
    )
    return "Reset your password", text, html