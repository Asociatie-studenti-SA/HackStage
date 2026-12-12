"""Text normalisation helpers: slugs, song keys and category detection."""

from __future__ import annotations

import re
import unicodedata

from .models import Category

_TITLE_NOISE = re.compile(
    r"[\(\[][^\)\]]*(official|video|audio|lyric|visualizer|live|clip)[^\)\]]*[\)\]]",
    re.IGNORECASE,
)
_NON_SLUG = re.compile(r"[^a-z0-9]+")
_MENTION_OR_LINK = re.compile(r"(@[\w.]+|https?://\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.]+)")
_WHITESPACE = re.compile(r"\s+")

_CATEGORY_KEYWORDS: tuple[tuple[Category, tuple[str, ...]], ...] = (
    ("mancare", ("mancare", "food", "langos", "shaorma", "burger", "pizza", "snack", "foodtruck")),
    ("dans", ("dans", "dance", "choreo", "challenge", "coregrafie", "hora")),
    ("noapte", ("noapte", "night", "laser", "afterparty", "after party", "rave", "lights")),
    ("prietenie", ("prieteni", "prietenie", "squad", "friends", "gasca", "crew", "besties")),
)


def fold_diacritics(text: str) -> str:
    """Return `text` lower-cased with Romanian (and other) diacritics removed."""
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).lower()


def slugify(text: str, max_length: int = 40) -> str:
    slug = _NON_SLUG.sub("-", fold_diacritics(text)).strip("-")
    return slug[:max_length].rstrip("-") or "x"


def scrub_personal_references(text: str) -> str:
    """Remove @mentions, links and e-mail addresses from free text."""
    return _WHITESPACE.sub(" ", _MENTION_OR_LINK.sub("", text)).strip()


def clean_song_title(title: str) -> str:
    return _WHITESPACE.sub(" ", _TITLE_NOISE.sub("", title)).strip(" -|")


def split_artist_and_song(title: str) -> tuple[str, str]:
    """Split a music video title such as ``"Artist - Song (Official Video)"``."""
    cleaned = clean_song_title(title)
    for separator in (" - ", " – ", " — ", " | "):
        if separator in cleaned:
            artist, song = cleaned.split(separator, 1)
            return artist.strip(), clean_song_title(song)
    return "", cleaned


def song_key(artist: str, song_title: str) -> str:
    return f"{slugify(artist, 30)}--{slugify(song_title, 40)}"


def classify_category(*texts: str) -> Category:
    haystack = " ".join(fold_diacritics(text) for text in texts)
    for category, keywords in _CATEGORY_KEYWORDS:
        if any(keyword in haystack for keyword in keywords):
            return category
    return "general"
