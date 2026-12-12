"""5-second Redis-stream vote drainer with offline sandbox buffer (SPEC Section 8.2 & 8.3).

Drains live StageBuddy crowd votes from Upstash Redis ``votes:stream`` in 5-second
CPU-only batches, enforces live-window + 5s network-flight grace + 5s per-ticket
toggle cooldown, aggregates idempotent per-artist tallies (``>= 25`` quorum,
clamped ``8%..92%`` split bar), and sinks into Postgres ``stage_votes`` with an
offline retry buffer when storage is unavailable or running in sandbox mode.
"""

from __future__ import annotations

import json
import logging
import os
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Protocol

LOGGER = logging.getLogger(__name__)

DRAIN_INTERVAL_SEC = 5
LIVE_GRACE_BUFFER_SEC = 5
VOTE_COOLDOWN_SEC = 5
SENTIMENT_QUORUM = 25
SENTIMENT_CLAMP_MIN_PCT = 8.0
SENTIMENT_CLAMP_MAX_PCT = 92.0
DEFAULT_BATCH_SIZE = 500
HTTP_TIMEOUT_SEC = 5.0

VOTES_STREAM_KEY = "votes:stream"
ARTIST_STATUSES: tuple[str, ...] = ("UPCOMING", "LIVE", "ENDED")
VOTING_VISIBILITIES: tuple[str, ...] = ("PUBLIC_BAR", "PRIVATE_FOH_PULSE")


def artist_status_key(artist_id: str) -> str:
    return f"artist:{artist_id}:status"


def votes_hash_key(artist_id: str) -> str:
    return f"votes:{artist_id}"


def tally_hash_key(artist_id: str) -> str:
    return f"tally:{artist_id}"


@dataclass(frozen=True)
class HttpRequest:
    """Transport-agnostic HTTP request used by Redis/Supabase REST clients and tests."""

    method: str
    url: str
    headers: Mapping[str, str]
    body: bytes | None = None
    timeout: float = HTTP_TIMEOUT_SEC


Transport = Callable[[HttpRequest], Any]


def urllib_transport(request: HttpRequest) -> Any:
    """Minimal stdlib JSON HTTP transport."""
    req = urllib.request.Request(
        request.url,
        data=request.body,
        headers=dict(request.headers),
        method=request.method,
    )
    try:
        with urllib.request.urlopen(req, timeout=request.timeout) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Vote drainer transport failed for {request.url.split('?', 1)[0]}: {exc}") from exc


@dataclass(frozen=True)
class ArtistStatusRecord:
    """Authoritative live voting window state for one stage artist."""

    artist_id: str
    status: str = "LIVE"
    ended_at_epoch_sec: float | None = None
    voting_visibility: str = "PUBLIC_BAR"


@dataclass(frozen=True)
class VoteStreamEntry:
    """Normalized vote event read from ``votes:stream`` or the sandbox buffer."""

    entry_id: str
    artist_id: str
    ticket_id: str
    vote: int
    event_epoch_sec: float
    user_id: str | None = None
    idempotency_key: str | None = None

    @property
    def dedup_key(self) -> str:
        return self.idempotency_key or self.entry_id


@dataclass(frozen=True)
class ArtistVoteTally:
    """Idempotent aggregated vote tally and clamped split-bar projection."""

    artist_id: str
    likes: int
    dislikes: int
    total_votes: int
    quorum_met: bool
    bar_visible: bool
    voting_visibility: str
    clamped_like_pct: float | None
    updated_at_utc: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class RejectedVoteEvent:
    """Vote entry rejected by live-window, cooldown, or schema guards."""

    entry_id: str
    artist_id: str
    ticket_id: str
    reason: str
    http_status: int
    message: str


@dataclass(frozen=True)
class DrainReport:
    """Deterministic outcome of a single 5-second stream drain cycle."""

    batch_size: int
    drained_count: int
    applied_count: int
    noop_count: int
    rejected_count: int
    acked_entry_ids: tuple[str, ...]
    buffered_retry_count: int
    tallies: dict[str, ArtistVoteTally]
    rejected: tuple[RejectedVoteEvent, ...]
    mode: str
    drained_at_utc: str


class VoteStreamSource(Protocol):
    """Protocol implemented by Upstash Redis and the offline sandbox buffer."""

    mode: str

    def read_batch(self, count: int = DEFAULT_BATCH_SIZE) -> list[VoteStreamEntry]:
        ...

    def ack(self, entry_ids: Sequence[str]) -> int:
        ...

    def get_artist_status(self, artist_id: str) -> ArtistStatusRecord:
        ...


class VoteSink(Protocol):
    """Protocol implemented by Postgres/Supabase and the in-memory sandbox sink."""

    def load_state(
        self,
    ) -> tuple[
        dict[tuple[str, str], tuple[int, float, str | None]],
        set[str],
        set[str],
    ]:
        ...

    def flush(
        self,
        upserts: Sequence[tuple[str, str, int, float, str | None]],
        tallies: Mapping[str, ArtistVoteTally],
        processed_entry_ids: Iterable[str],
        processed_dedup_keys: Iterable[str],
    ) -> None:
        ...


def stream_id_sort_key(entry_id: str) -> tuple[int, int, int, str]:
    """Sort Redis stream IDs ``<ms>-<seq>`` numerically, with safe lexical fallback."""
    parts = entry_id.split("-", 1)
    if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
        return (0, int(parts[0]), int(parts[1]), entry_id)
    return (1, 0, 0, entry_id)


def normalize_vote_value(raw_vote: Any) -> int:
    """Normalize ``1`` / ``-1`` (or ``like`` / ``dislike``) into ``1`` or ``-1``."""
    if isinstance(raw_vote, bool):
        raise ValueError("vote must not be a boolean")
    if isinstance(raw_vote, (int, float)) and raw_vote in (1, -1):
        return int(raw_vote)
    if isinstance(raw_vote, str):
        cleaned = raw_vote.strip().lower()
        if cleaned in ("1", "+1", "like", "up"):
            return 1
        if cleaned in ("-1", "dislike", "down"):
            return -1
    raise ValueError(f"Unsupported vote value: {raw_vote!r}")


def clamp_split_pct(likes: int, dislikes: int) -> float:
    """Compute green split ratio clamped strictly to ``[8.0, 92.0]`` per SPEC 8.2."""
    total = likes + dislikes
    if total <= 0:
        return 50.0
    raw_pct = (likes / total) * 100.0
    return round(max(SENTIMENT_CLAMP_MIN_PCT, min(SENTIMENT_CLAMP_MAX_PCT, raw_pct)), 2)


def parse_stream_entry(raw: Mapping[str, Any]) -> VoteStreamEntry:
    """Validate and convert a raw mapping into a normalized ``VoteStreamEntry``."""
    entry_id = str(raw.get("entry_id") or raw.get("id") or "").strip()
    artist_id = str(raw.get("artist_id") or "").strip()
    ticket_id = str(raw.get("ticket_id") or "").strip()
    if not entry_id:
        raise ValueError("entry_id must be non-empty")
    if not artist_id:
        raise ValueError("artist_id must be non-empty")
    if not ticket_id:
        raise ValueError("ticket_id must be non-empty")

    vote = normalize_vote_value(raw.get("vote"))
    epoch_raw = raw.get("event_epoch_sec")
    if epoch_raw is None or isinstance(epoch_raw, bool):
        raise ValueError("event_epoch_sec must be numeric")
    event_epoch_sec = float(epoch_raw)
    if event_epoch_sec < 0:
        raise ValueError("event_epoch_sec must be non-negative")

    user_raw = raw.get("user_id")
    user_id = str(user_raw).strip() if isinstance(user_raw, str) and user_raw.strip() else None
    idem_raw = raw.get("idempotency_key")
    idempotency_key = str(idem_raw).strip() if isinstance(idem_raw, str) and idem_raw.strip() else None

    return VoteStreamEntry(
        entry_id=entry_id,
        artist_id=artist_id,
        ticket_id=ticket_id,
        vote=vote,
        event_epoch_sec=event_epoch_sec,
        user_id=user_id,
        idempotency_key=idempotency_key,
    )


def _format_utc(now: datetime | None) -> str:
    moment = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(microsecond=0)
    return moment.isoformat().replace("+00:00", "Z")


class SandboxVoteStreamBuffer:
    """Deterministic in-memory Redis stream buffer for offline development & tests."""

    mode = "sandbox"

    def __init__(self) -> None:
        self._entries: dict[str, VoteStreamEntry] = {}
        self._acked_ids: set[str] = set()
        self._artist_statuses: dict[str, ArtistStatusRecord] = {}
        self._seq_counter = 0

    def set_artist_status(
        self,
        artist_id: str,
        status: str,
        *,
        ended_at_epoch_sec: float | None = None,
        voting_visibility: str = "PUBLIC_BAR",
    ) -> ArtistStatusRecord:
        normalized_status = status.strip().upper()
        if normalized_status not in ARTIST_STATUSES:
            raise ValueError(f"status must be one of {ARTIST_STATUSES}")
        if voting_visibility not in VOTING_VISIBILITIES:
            raise ValueError(f"voting_visibility must be one of {VOTING_VISIBILITIES}")
        record = ArtistStatusRecord(
            artist_id=artist_id,
            status=normalized_status,
            ended_at_epoch_sec=ended_at_epoch_sec,
            voting_visibility=voting_visibility,
        )
        self._artist_statuses[artist_id] = record
        return record

    def get_artist_status(self, artist_id: str) -> ArtistStatusRecord:
        return self._artist_statuses.get(artist_id, ArtistStatusRecord(artist_id=artist_id))

    def xadd(
        self,
        artist_id: str,
        ticket_id: str,
        vote: int | str,
        *,
        event_epoch_sec: float,
        entry_id: str | None = None,
        user_id: str | None = None,
        idempotency_key: str | None = None,
    ) -> str:
        if entry_id is None:
            ms = int(round(event_epoch_sec * 1000))
            generated_id = f"{ms}-{self._seq_counter}"
            self._seq_counter += 1
        else:
            generated_id = entry_id
        parsed = parse_stream_entry(
            {
                "entry_id": generated_id,
                "artist_id": artist_id,
                "ticket_id": ticket_id,
                "vote": vote,
                "event_epoch_sec": event_epoch_sec,
                "user_id": user_id,
                "idempotency_key": idempotency_key,
            }
        )
        self._entries[parsed.entry_id] = parsed
        if entry_id is not None:
            self._acked_ids.discard(parsed.entry_id)
        return parsed.entry_id

    def redeliver(self, entry_ids: Iterable[str]) -> int:
        """Mark previously acknowledged entries unacked to simulate Redis PEL redelivery."""
        requeued = 0
        for eid in entry_ids:
            if eid in self._entries and eid in self._acked_ids:
                self._acked_ids.discard(eid)
                requeued += 1
        return requeued

    def xadd_batch(self, entries: Iterable[VoteStreamEntry | Mapping[str, Any]]) -> list[str]:
        added_ids: list[str] = []
        for item in entries:
            entry = item if isinstance(item, VoteStreamEntry) else parse_stream_entry(item)
            self._entries[entry.entry_id] = entry
            added_ids.append(entry.entry_id)
        return added_ids

    def seed_quorum(
        self,
        artist_id: str,
        *,
        likes: int = 20,
        dislikes: int = 5,
        base_epoch_sec: float = 1_783_710_000.0,
        ticket_prefix: str = "seed-tkt",
    ) -> list[str]:
        """Pre-seed ``>= 25`` verified ticket votes for the showcase LIVE artist."""
        if likes < 0 or dislikes < 0 or (likes + dislikes) < SENTIMENT_QUORUM:
            raise ValueError(f"Showcase seed requires >= {SENTIMENT_QUORUM} total votes")
        self.set_artist_status(artist_id, "LIVE")
        added: list[str] = []
        idx = 0
        for _ in range(likes):
            idx += 1
            added.append(
                self.xadd(
                    artist_id,
                    f"{ticket_prefix}-{idx:03d}",
                    1,
                    event_epoch_sec=base_epoch_sec + idx,
                    user_id=f"seed-user-{idx:03d}",
                )
            )
        for _ in range(dislikes):
            idx += 1
            added.append(
                self.xadd(
                    artist_id,
                    f"{ticket_prefix}-{idx:03d}",
                    -1,
                    event_epoch_sec=base_epoch_sec + idx,
                    user_id=f"seed-user-{idx:03d}",
                )
            )
        return added

    def read_batch(self, count: int = DEFAULT_BATCH_SIZE) -> list[VoteStreamEntry]:
        if count <= 0:
            raise ValueError("count must be positive")
        pending = [
            entry
            for entry_id, entry in self._entries.items()
            if entry_id not in self._acked_ids
        ]
        pending.sort(key=lambda item: stream_id_sort_key(item.entry_id))
        return pending[:count]

    def ack(self, entry_ids: Sequence[str]) -> int:
        newly_acked = 0
        for entry_id in entry_ids:
            if entry_id in self._entries and entry_id not in self._acked_ids:
                self._acked_ids.add(entry_id)
                newly_acked += 1
        return newly_acked

    def pending_count(self) -> int:
        return sum(1 for entry_id in self._entries if entry_id not in self._acked_ids)


class UpstashVoteStreamSource:
    """Upstash Redis REST client for ``votes:stream`` and ``artist:{id}:status``."""

    mode = "live"

    def __init__(
        self,
        rest_url: str,
        rest_token: str,
        *,
        transport: Transport = urllib_transport,
        stream_key: str = VOTES_STREAM_KEY,
    ) -> None:
        self._rest_url = rest_url.rstrip("/")
        self._rest_token = rest_token
        self._transport = transport
        self._stream_key = stream_key
        self._cursor = "-"

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._rest_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    def read_batch(self, count: int = DEFAULT_BATCH_SIZE) -> list[VoteStreamEntry]:
        req = HttpRequest(
            method="POST",
            url=f"{self._rest_url}/pipeline",
            headers=self._headers(),
            body=json.dumps([["XRANGE", self._stream_key, self._cursor, "+", "COUNT", str(count)]]).encode("utf-8"),
        )
        payload = self._transport(req)
        if not isinstance(payload, list) or not payload:
            return []
        raw_items = payload[0].get("result") if isinstance(payload[0], Mapping) else payload[0]
        if not isinstance(raw_items, list):
            return []

        entries: list[VoteStreamEntry] = []
        for item in raw_items:
            if not isinstance(item, list) or len(item) != 2:
                continue
            entry_id = str(item[0])
            fields = _pairs_to_dict(item[1])
            fields["entry_id"] = entry_id
            entries.append(parse_stream_entry(fields))
        if entries:
            self._cursor = f"({entries[-1].entry_id}"
        return entries

    def ack(self, entry_ids: Sequence[str]) -> int:
        if not entry_ids:
            return 0
        req = HttpRequest(
            method="POST",
            url=f"{self._rest_url}/pipeline",
            headers=self._headers(),
            body=json.dumps([["XDEL", self._stream_key, *entry_ids]]).encode("utf-8"),
        )
        payload = self._transport(req)
        if isinstance(payload, list) and payload and isinstance(payload[0], Mapping):
            return int(payload[0].get("result") or 0)
        return len(entry_ids)

    def get_artist_status(self, artist_id: str) -> ArtistStatusRecord:
        req = HttpRequest(
            method="POST",
            url=f"{self._rest_url}/pipeline",
            headers=self._headers(),
            body=json.dumps([["GET", artist_status_key(artist_id)]]).encode("utf-8"),
        )
        payload = self._transport(req)
        raw = None
        if isinstance(payload, list) and payload and isinstance(payload[0], Mapping):
            raw = payload[0].get("result")
        if isinstance(raw, str) and raw.strip().upper() in ARTIST_STATUSES:
            return ArtistStatusRecord(artist_id=artist_id, status=raw.strip().upper())
        return ArtistStatusRecord(artist_id=artist_id)


def _pairs_to_dict(raw_fields: Any) -> dict[str, Any]:
    if isinstance(raw_fields, Mapping):
        return dict(raw_fields)
    if not isinstance(raw_fields, list):
        return {}
    out: dict[str, Any] = {}
    for idx in range(0, len(raw_fields) - 1, 2):
        out[str(raw_fields[idx])] = raw_fields[idx + 1]
    return out


class InMemoryVoteSink:
    """Deterministic in-memory Postgres ``stage_votes`` sink for offline runs/tests."""

    def __init__(self, *, fail_next_flush: bool = False) -> None:
        self.votes: dict[tuple[str, str], tuple[int, float, str | None]] = {}
        self.processed_entry_ids: set[str] = set()
        self.processed_dedup_keys: set[str] = set()
        self.tallies: dict[str, ArtistVoteTally] = {}
        self.flush_calls = 0
        self.fail_next_flush = fail_next_flush

    def load_state(
        self,
    ) -> tuple[
        dict[tuple[str, str], tuple[int, float, str | None]],
        set[str],
        set[str],
    ]:
        return (
            dict(self.votes),
            set(self.processed_entry_ids),
            set(self.processed_dedup_keys),
        )

    def flush(
        self,
        upserts: Sequence[tuple[str, str, int, float, str | None]],
        tallies: Mapping[str, ArtistVoteTally],
        processed_entry_ids: Iterable[str],
        processed_dedup_keys: Iterable[str],
    ) -> None:
        if self.fail_next_flush:
            self.fail_next_flush = False
            raise RuntimeError("Simulated Postgres write failure")
        self.flush_calls += 1
        for artist_id, ticket_id, vote, epoch_sec, user_id in upserts:
            self.votes[(artist_id, ticket_id)] = (vote, epoch_sec, user_id)
        for artist_id, tally in tallies.items():
            self.tallies[artist_id] = tally
        self.processed_entry_ids.update(processed_entry_ids)
        self.processed_dedup_keys.update(processed_dedup_keys)


class SupabaseVoteSink:
    """Supabase PostgREST idempotent upsert sink for ``stage_votes``."""

    def __init__(
        self,
        supabase_url: str,
        service_role_key: str,
        *,
        transport: Transport = urllib_transport,
    ) -> None:
        self._base_url = supabase_url.rstrip("/")
        self._service_key = service_role_key
        self._transport = transport
        self._fallback_cache = InMemoryVoteSink()

    def load_state(
        self,
    ) -> tuple[
        dict[tuple[str, str], tuple[int, float, str | None]],
        set[str],
        set[str],
    ]:
        return self._fallback_cache.load_state()

    def flush(
        self,
        upserts: Sequence[tuple[str, str, int, float, str | None]],
        tallies: Mapping[str, ArtistVoteTally],
        processed_entry_ids: Iterable[str],
        processed_dedup_keys: Iterable[str],
    ) -> None:
        if upserts:
            rows = [
                {
                    "artist_id": artist_id,
                    "ticket_id": ticket_id,
                    "user_id": user_id or ticket_id,
                    "vote_value": vote,
                    "voted_at_epoch_sec": epoch_sec,
                }
                for artist_id, ticket_id, vote, epoch_sec, user_id in upserts
            ]
            req = HttpRequest(
                method="POST",
                url=f"{self._base_url}/rest/v1/stage_votes?on_conflict=artist_id,user_id",
                headers={
                    "apikey": self._service_key,
                    "Authorization": f"Bearer {self._service_key}",
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates",
                },
                body=json.dumps(rows).encode("utf-8"),
            )
            self._transport(req)
        self._fallback_cache.flush(upserts, tallies, processed_entry_ids, processed_dedup_keys)


class VoteDrainer:
    """Deterministic 5-second Redis-stream vote drainer with offline retry buffer."""

    def __init__(
        self,
        source: VoteStreamSource | None = None,
        sink: VoteSink | None = None,
        *,
        environ: Mapping[str, str] | None = None,
        transport: Transport = urllib_transport,
        retry_buffer_path: Path | None = None,
    ) -> None:
        env = os.environ if environ is None else environ
        self.source = source or _build_source(env, transport)
        self.sink = sink or _build_sink(env, transport)
        self._retry_buffer_path = retry_buffer_path
        self.offline_retry_buffer: list[VoteStreamEntry] = self._load_retry_buffer()

    def _load_retry_buffer(self) -> list[VoteStreamEntry]:
        if self._retry_buffer_path is None or not self._retry_buffer_path.exists():
            return []
        try:
            raw = json.loads(self._retry_buffer_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return []
        if not isinstance(raw, list):
            return []
        return [parse_stream_entry(item) for item in raw if isinstance(item, Mapping)]

    def _save_retry_buffer(self) -> None:
        if self._retry_buffer_path is None:
            return
        self._retry_buffer_path.parent.mkdir(parents=True, exist_ok=True)
        payload = [asdict(entry) for entry in self.offline_retry_buffer]
        self._retry_buffer_path.write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    def drain_once(
        self,
        batch_size: int = DEFAULT_BATCH_SIZE,
        *,
        now: datetime | None = None,
    ) -> DrainReport:
        """Drain up to ``batch_size`` entries deterministically and idempotently."""
        timestamp_utc = _format_utc(now)
        live_batch = self.source.read_batch(batch_size)
        combined = _merge_dedup_stream_entries(self.offline_retry_buffer, live_batch)

        staged_votes, committed_entry_ids, committed_dedup_keys = self.sink.load_state()
        staged_upserts: dict[tuple[str, str], tuple[str, str, int, float, str | None]] = {}
        staged_entry_ids: list[str] = []
        staged_dedup_keys: list[str] = []
        rejected: list[RejectedVoteEvent] = []
        applied_count = 0
        noop_count = 0

        for entry in combined:
            if entry.entry_id in committed_entry_ids or entry.dedup_key in committed_dedup_keys:
                noop_count += 1
                staged_entry_ids.append(entry.entry_id)
                continue

            status_rec = self.source.get_artist_status(entry.artist_id)
            window_rejection = _check_live_window(entry, status_rec)
            if window_rejection is not None:
                rejected.append(window_rejection)
                staged_entry_ids.append(entry.entry_id)
                committed_dedup_keys.add(entry.dedup_key)
                staged_dedup_keys.append(entry.dedup_key)
                continue

            key = (entry.artist_id, entry.ticket_id)
            previous = staged_votes.get(key)
            if previous is not None:
                prev_vote, prev_epoch, _ = previous
                if prev_vote == entry.vote:
                    noop_count += 1
                    staged_entry_ids.append(entry.entry_id)
                    committed_dedup_keys.add(entry.dedup_key)
                    staged_dedup_keys.append(entry.dedup_key)
                    continue
                if 0.0 <= (entry.event_epoch_sec - prev_epoch) < VOTE_COOLDOWN_SEC:
                    rejected.append(
                        RejectedVoteEvent(
                            entry_id=entry.entry_id,
                            artist_id=entry.artist_id,
                            ticket_id=entry.ticket_id,
                            reason="COOLDOWN_ACTIVE",
                            http_status=429,
                            message="5-second vote toggle cooldown active",
                        )
                    )
                    staged_entry_ids.append(entry.entry_id)
                    committed_dedup_keys.add(entry.dedup_key)
                    staged_dedup_keys.append(entry.dedup_key)
                    continue

            staged_votes[key] = (entry.vote, entry.event_epoch_sec, entry.user_id)
            staged_upserts[key] = (
                entry.artist_id,
                entry.ticket_id,
                entry.vote,
                entry.event_epoch_sec,
                entry.user_id,
            )
            staged_entry_ids.append(entry.entry_id)
            committed_entry_ids.add(entry.entry_id)
            committed_dedup_keys.add(entry.dedup_key)
            staged_dedup_keys.append(entry.dedup_key)
            applied_count += 1

        tallies = _compute_tallies(staged_votes, self.source, timestamp_utc)

        try:
            self.sink.flush(
                list(staged_upserts.values()),
                tallies,
                staged_entry_ids,
                staged_dedup_keys,
            )
        except Exception as exc:
            LOGGER.warning("Vote sink flush failed; retaining %d entries in offline buffer: %s", len(combined), exc)
            self.offline_retry_buffer = list(combined)
            self._save_retry_buffer()
            committed_tallies = dict(getattr(self.sink, "tallies", {}))
            return DrainReport(
                batch_size=batch_size,
                drained_count=len(combined),
                applied_count=0,
                noop_count=0,
                rejected_count=0,
                acked_entry_ids=(),
                buffered_retry_count=len(self.offline_retry_buffer),
                tallies=committed_tallies,
                rejected=(),
                mode=getattr(self.source, "mode", "sandbox"),
                drained_at_utc=timestamp_utc,
            )

        self.offline_retry_buffer = []
        self._save_retry_buffer()
        if staged_entry_ids:
            self.source.ack(staged_entry_ids)

        return DrainReport(
            batch_size=batch_size,
            drained_count=len(combined),
            applied_count=applied_count,
            noop_count=noop_count,
            rejected_count=len(rejected),
            acked_entry_ids=tuple(staged_entry_ids),
            buffered_retry_count=0,
            tallies=tallies,
            rejected=tuple(rejected),
            mode=getattr(self.source, "mode", "sandbox"),
            drained_at_utc=timestamp_utc,
        )

    def run_loop(
        self,
        max_iterations: int | None = None,
        *,
        interval_sec: float = DRAIN_INTERVAL_SEC,
        sleep_fn: Callable[[float], None] = time.sleep,
        stop_event: threading.Event | None = None,
        batch_size: int = DEFAULT_BATCH_SIZE,
    ) -> list[DrainReport]:
        """Run the 5-second drain loop until ``max_iterations`` or ``stop_event``."""
        reports: list[DrainReport] = []
        iteration = 0
        while True:
            if stop_event is not None and stop_event.is_set():
                break
            reports.append(self.drain_once(batch_size=batch_size))
            iteration += 1
            if max_iterations is not None and iteration >= max_iterations:
                break
            if stop_event is not None and stop_event.is_set():
                break
            sleep_fn(interval_sec)
        return reports


def _merge_dedup_stream_entries(
    buffered: Sequence[VoteStreamEntry],
    incoming: Sequence[VoteStreamEntry],
) -> list[VoteStreamEntry]:
    by_id: dict[str, VoteStreamEntry] = {}
    for entry in buffered:
        by_id[entry.entry_id] = entry
    for entry in incoming:
        by_id[entry.entry_id] = entry
    merged = list(by_id.values())
    merged.sort(
        key=lambda item: (
            stream_id_sort_key(item.entry_id),
            item.event_epoch_sec,
            item.artist_id,
            item.ticket_id,
        )
    )
    return merged


def _check_live_window(entry: VoteStreamEntry, status_rec: ArtistStatusRecord) -> RejectedVoteEvent | None:
    if status_rec.status == "UPCOMING":
        return RejectedVoteEvent(
            entry_id=entry.entry_id,
            artist_id=entry.artist_id,
            ticket_id=entry.ticket_id,
            reason="ARTIST_NOT_LIVE",
            http_status=409,
            message="Live set has not started yet",
        )
    if status_rec.status == "ENDED":
        if status_rec.ended_at_epoch_sec is None or (
            entry.event_epoch_sec > status_rec.ended_at_epoch_sec + LIVE_GRACE_BUFFER_SEC
        ):
            return RejectedVoteEvent(
                entry_id=entry.entry_id,
                artist_id=entry.artist_id,
                ticket_id=entry.ticket_id,
                reason="LIVE_SET_ENDED",
                http_status=409,
                message="Live set ended — voting closed",
            )
    return None


def _compute_tallies(
    votes_map: Mapping[tuple[str, str], tuple[int, float, str | None]],
    source: VoteStreamSource,
    timestamp_utc: str,
) -> dict[str, ArtistVoteTally]:
    counts: dict[str, list[int]] = {}
    for (artist_id, _ticket_id), (vote_val, _epoch, _user_id) in votes_map.items():
        bucket = counts.setdefault(artist_id, [0, 0])
        if vote_val > 0:
            bucket[0] += 1
        else:
            bucket[1] += 1

    tallies: dict[str, ArtistVoteTally] = {}
    for artist_id in sorted(counts):
        likes, dislikes = counts[artist_id]
        total = likes + dislikes
        quorum_met = total >= SENTIMENT_QUORUM
        status_rec = source.get_artist_status(artist_id)
        bar_visible = quorum_met and status_rec.voting_visibility == "PUBLIC_BAR"
        clamped = clamp_split_pct(likes, dislikes) if quorum_met else None
        tallies[artist_id] = ArtistVoteTally(
            artist_id=artist_id,
            likes=likes,
            dislikes=dislikes,
            total_votes=total,
            quorum_met=quorum_met,
            bar_visible=bar_visible,
            voting_visibility=status_rec.voting_visibility,
            clamped_like_pct=clamped,
            updated_at_utc=timestamp_utc,
        )
    return tallies


def _build_source(env: Mapping[str, str], transport: Transport) -> VoteStreamSource:
    force_sandbox = env.get("STAGEBUDDY_FORCE_SANDBOX", "").strip().lower() in ("1", "true", "yes")
    url = env.get("UPSTASH_REDIS_REST_URL", "").strip()
    token = env.get("UPSTASH_REDIS_REST_TOKEN", "").strip()
    if not force_sandbox and url and token:
        return UpstashVoteStreamSource(url, token, transport=transport)
    return SandboxVoteStreamBuffer()


def _build_sink(env: Mapping[str, str], transport: Transport) -> VoteSink:
    force_sandbox = env.get("STAGEBUDDY_FORCE_SANDBOX", "").strip().lower() in ("1", "true", "yes")
    url = env.get("SUPABASE_URL", "").strip()
    key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not force_sandbox and url and key:
        return SupabaseVoteSink(url, key, transport=transport)
    return InMemoryVoteSink()


__all__ = [
    "ARTIST_STATUSES",
    "ArtistStatusRecord",
    "ArtistVoteTally",
    "DRAIN_INTERVAL_SEC",
    "DrainReport",
    "InMemoryVoteSink",
    "LIVE_GRACE_BUFFER_SEC",
    "RejectedVoteEvent",
    "SENTIMENT_CLAMP_MAX_PCT",
    "SENTIMENT_CLAMP_MIN_PCT",
    "SENTIMENT_QUORUM",
    "SandboxVoteStreamBuffer",
    "SupabaseVoteSink",
    "UpstashVoteStreamSource",
    "VOTES_STREAM_KEY",
    "VOTE_COOLDOWN_SEC",
    "VOTING_VISIBILITIES",
    "VoteDrainer",
    "VoteStreamEntry",
    "artist_status_key",
    "clamp_split_pct",
    "normalize_vote_value",
    "parse_stream_entry",
    "stream_id_sort_key",
    "tally_hash_key",
    "votes_hash_key",
]
