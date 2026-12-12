"""Live trend sources: YouTube Data API v3 and Bright Data with Apify failover.

Each source yields *raw records* in one shared shape::

    {"platform", "video_id", "region", "title", "music_title", "music_artist",
     "views", "likes", "published_at", "source_payload"}

`source_payload` keeps the provider item (with its creator handles, avatars
and comments) only until `agent1.privacy.strip_pii` drops it, which the
scanner does record by record as they are yielded.

Credentials come from the environment and are never logged:
`YOUTUBE_API_KEY`, `BRIGHTDATA_API_TOKEN` + `BRIGHTDATA_DATASET_ID`,
`APIFY_TOKEN` + `APIFY_ACTOR_ID`.
"""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

LOGGER = logging.getLogger(__name__)

YOUTUBE_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
YOUTUBE_MUSIC_CATEGORY_ID = "10"
YOUTUBE_PAGE_SIZE = 50
YOUTUBE_MAX_PAGES_PER_REGION = 4
BRIGHTDATA_SCRAPE_URL = "https://api.brightdata.com/datasets/v3/scrape"
APIFY_RUN_SYNC_URL = "https://api.apify.com/v2/acts/{actor}/run-sync-get-dataset-items"
FESTIVAL_KEYWORDS = ("festival romania", "costinesti", "beach please", "nibiru festival")
HTTP_TIMEOUT_SEC = 20.0

RawRecord = dict[str, Any]


class SourceError(RuntimeError):
    """A live source failed; the message never contains credentials."""


@dataclass(frozen=True)
class HttpRequest:
    method: str
    url: str
    headers: Mapping[str, str] = field(default_factory=dict)
    body: Any = None


Transport = Callable[[HttpRequest], Any]


def urllib_transport(request: HttpRequest) -> Any:
    """Send `request` and return the decoded JSON body."""
    data = None if request.body is None else json.dumps(request.body).encode("utf-8")
    headers = {"Accept": "application/json", **request.headers}
    if data is not None:
        headers["Content-Type"] = "application/json"
    http_request = urllib.request.Request(request.url, data=data, headers=headers, method=request.method)
    host = urllib.parse.urlsplit(request.url).netloc
    try:
        with urllib.request.urlopen(http_request, timeout=HTTP_TIMEOUT_SEC) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        raise SourceError(f"{host} answered HTTP {error.code}") from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        raise SourceError(f"{host} request failed: {type(error).__name__}") from None


class YouTubeClient:
    """`videos.list?chart=mostPopular` for the Music category, 4 pages per region."""

    def __init__(self, api_key: str, transport: Transport = urllib_transport) -> None:
        self._api_key = api_key
        self._transport = transport

    def fetch(self, regions: tuple[str, ...], limit: int) -> Iterator[RawRecord]:
        emitted = 0
        for region in regions:
            for item in self._region_items(region):
                if emitted >= limit:
                    return
                emitted += 1
                yield normalize_youtube_item(item, region)

    def _region_items(self, region: str) -> Iterator[Mapping[str, Any]]:
        page_token = ""
        for _ in range(YOUTUBE_MAX_PAGES_PER_REGION):
            payload = self._transport(HttpRequest("GET", self._page_url(region, page_token)))
            if not isinstance(payload, Mapping):
                raise SourceError("YouTube returned an unexpected payload")
            yield from (item for item in payload.get("items", []) if isinstance(item, Mapping))
            page_token = payload.get("nextPageToken", "")
            if not page_token:
                return

    def _page_url(self, region: str, page_token: str) -> str:
        params = {
            "part": "snippet,statistics",
            "chart": "mostPopular",
            "videoCategoryId": YOUTUBE_MUSIC_CATEGORY_ID,
            "regionCode": region,
            "maxResults": str(YOUTUBE_PAGE_SIZE),
            "key": self._api_key,
        }
        if page_token:
            params["pageToken"] = page_token
        return f"{YOUTUBE_VIDEOS_URL}?{urllib.parse.urlencode(params)}"


def normalize_youtube_item(item: Mapping[str, Any], region: str) -> RawRecord:
    snippet = item.get("snippet", {})
    statistics = item.get("statistics", {})
    return {
        "platform": "youtube",
        "video_id": item.get("id"),
        "region": region,
        "title": snippet.get("title", ""),
        "music_title": None,
        "music_artist": None,
        "views": statistics.get("viewCount"),
        "likes": statistics.get("likeCount"),
        "published_at": snippet.get("publishedAt"),
        "source_payload": item,
    }


class SocialScraperClient:
    """Logged-out public short-video posts: Bright Data first, Apify on failure."""

    def __init__(
        self,
        brightdata: tuple[str, str] | None,
        apify: tuple[str, str] | None,
        transport: Transport = urllib_transport,
    ) -> None:
        self._brightdata = brightdata
        self._apify = apify
        self._transport = transport

    def fetch(self, regions: tuple[str, ...], limit: int) -> Iterator[RawRecord]:
        items = self._fetch_items(regions, limit)
        for item in items[:limit]:
            yield normalize_social_item(item)

    def _fetch_items(self, regions: tuple[str, ...], limit: int) -> list[Mapping[str, Any]]:
        if self._brightdata is not None:
            try:
                return self._brightdata_items(regions, limit)
            except SourceError as error:
                LOGGER.warning("Bright Data failed, failing over to Apify: %s", error)
        if self._apify is not None:
            return self._apify_items(limit)
        raise SourceError("no social scraper available")

    def _brightdata_items(self, regions: tuple[str, ...], limit: int) -> list[Mapping[str, Any]]:
        token, dataset_id = self._brightdata
        query = urllib.parse.urlencode({"dataset_id": dataset_id, "format": "json", "limit_per_input": limit})
        body = [{"search_keyword": keyword, "country": region} for region in regions for keyword in FESTIVAL_KEYWORDS]
        request = HttpRequest(
            "POST", f"{BRIGHTDATA_SCRAPE_URL}?{query}", {"Authorization": f"Bearer {token}"}, body
        )
        return _as_item_list(self._transport(request), "Bright Data")

    def _apify_items(self, limit: int) -> list[Mapping[str, Any]]:
        token, actor_id = self._apify
        url = APIFY_RUN_SYNC_URL.format(actor=urllib.parse.quote(actor_id, safe="~"))
        body = {"searchQueries": list(FESTIVAL_KEYWORDS), "resultsPerPage": limit}
        request = HttpRequest("POST", url, {"Authorization": f"Bearer {token}"}, body)
        return _as_item_list(self._transport(request), "Apify")


def normalize_social_item(item: Mapping[str, Any]) -> RawRecord:
    music = item.get("music") or item.get("musicMeta") or {}
    return {
        "platform": str(_first(item, "platform", default="tiktok")).lower(),
        "video_id": _first(item, "post_id", "id"),
        "region": _first(item, "region", "country", default=""),
        "title": _first(item, "description", "text", default=""),
        "music_title": _first(music, "title", "musicName"),
        "music_artist": _first(music, "authorname", "authorName", "musicAuthor"),
        "views": _first(item, "play_count", "playCount", "views"),
        "likes": _first(item, "digg_count", "diggCount", "likes"),
        "published_at": _published_at(item),
        "source_payload": item,
    }


def _first(record: Mapping[str, Any], *keys: str, default: Any = None) -> Any:
    for key in keys:
        value = record.get(key)
        if value not in (None, ""):
            return value
    return default


def _published_at(item: Mapping[str, Any]) -> str | None:
    iso = _first(item, "create_time_iso", "createTimeISO", "create_time")
    if isinstance(iso, str) and not iso.isdigit():
        return iso
    epoch = _first(item, "createTime", "create_time")
    try:
        return datetime.fromtimestamp(int(epoch), tz=timezone.utc).isoformat()
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def _as_item_list(payload: Any, provider: str) -> list[Mapping[str, Any]]:
    if not isinstance(payload, list):
        raise SourceError(f"{provider} returned an unexpected payload")
    return [item for item in payload if isinstance(item, Mapping)]
