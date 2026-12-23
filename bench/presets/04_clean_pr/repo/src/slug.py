from __future__ import annotations

import re

_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")


def slugify(text: str) -> str:
    """Convert an ASCII string into a lowercase URL-safe hyphenated slug.

    - Raises TypeError if `text` is not a `str`.
    - Lowercases text, replaces any sequence of non-alphanumeric ASCII characters with a single '-'.
    - Strips leading and trailing '-' characters.
    - Returns '' for empty or punctuation-only strings.
    """
    if not isinstance(text, str):
        raise TypeError("text must be a str")
    return _NON_ALNUM_RE.sub("-", text.lower()).strip("-")
