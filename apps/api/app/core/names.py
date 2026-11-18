import re

_UNSAFE = re.compile(r"[\x00-\x1f\x7f<>:\"/\\|?*]")


def safe_filename(name: str | None, fallback: str = "document") -> str:
    """Strip directories and unsafe characters from a user-supplied filename.

    The result is only ever used for display and download names, never as a path.
    """
    base = (name or "").replace("\\", "/").split("/")[-1]
    base = _UNSAFE.sub("_", base).strip(" .")
    return base[:120] or fallback