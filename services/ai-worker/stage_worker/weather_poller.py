"""15-minute Costinești ALARO-4 / Open-Meteo & MeteoAlarm CAP 1.2 weather poller.

Implements docs/SPEC.md Section 8.2 & 8.3 and architecture 02 Section 3.C:
  - Venue: Costinești Beach (43.952°N, 28.638°E, Constanța, Romania)
  - Poll cadence: every 15 minutes (900s, 96 calls/day) + MeteoAlarm CAP 1.2
  - Failover chain: ANM ALARO-4 -> Open-Meteo (ICON-EU + ECMWF IFS) ->
    OpenWeatherMap One Call 3.0 -> deterministic offline sandbox forecast
  - Output: ``weather_costinesti.json`` schema capped strictly <= 23 KB
"""

from __future__ import annotations

import json
import logging
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections.abc import Callable, Mapping, Sequence
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

LOGGER = logging.getLogger(__name__)

COSTINESTI_LAT = 43.952
COSTINESTI_LNG = 28.638
COSTINESTI_VENUE_SLUG = "costinesti-beach"
COSTINESTI_VENUE_NAME = "Costinești Beach"
COSTINESTI_COUNTY = "Constanța"
COSTINESTI_TIMEZONE = "Europe/Bucharest"

POLL_INTERVAL_SEC = 900
METEOALARM_INTERVAL_SEC = 180
CACHE_MAX_AGE_SEC = 300
MAX_WEATHER_JSON_BYTES = 23 * 1024
DEFAULT_FORECAST_HOURS = 36
HTTP_TIMEOUT_SEC = 8.0
STORM_GUST_THRESHOLD_KMH = 60.0

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
OPENWEATHER_URL = "https://api.openweathermap.org/data/3.0/onecall"

METEOALARM_LEVELS: tuple[str, ...] = ("NONE", "YELLOW", "ORANGE", "RED")
METEOALARM_LEVEL_NUMERIC: dict[str, int] = {
    "NONE": 1,
    "YELLOW": 2,
    "ORANGE": 3,
    "RED": 4,
}
STORM_TRIGGER_LEVELS = frozenset({"ORANGE", "RED"})
DEFAULT_REGION_TOKENS: tuple[str, ...] = (
    "RO-CT",
    "RO023",
    "RO13",
    "CONSTANȚA",
    "CONSTANTA",
    "COSTINEȘTI",
    "COSTINESTI",
    "LITORAL",
)

_WMO_CONDITIONS: dict[int, tuple[str, str, str]] = {
    0: ("clear", "Senin", "Clear"),
    1: ("partly_cloudy", "Parțial noros", "Partly cloudy"),
    2: ("partly_cloudy", "Parțial noros", "Partly cloudy"),
    3: ("cloudy", "Înnorat", "Cloudy"),
    45: ("fog", "Ceață", "Fog"),
    48: ("fog", "Ceață", "Fog"),
    51: ("drizzle", "Burniță", "Drizzle"),
    53: ("drizzle", "Burniță", "Drizzle"),
    55: ("drizzle", "Burniță", "Drizzle"),
    61: ("rain", "Ploaie ușoară", "Light rain"),
    63: ("rain", "Ploaie", "Rain"),
    65: ("heavy_rain", "Ploaie torențială", "Heavy rain"),
    80: ("showers", "Averse", "Showers"),
    81: ("showers", "Averse", "Showers"),
    82: ("heavy_showers", "Averse puternice", "Heavy showers"),
    95: ("thunderstorm", "Furtună", "Thunderstorm"),
    96: ("thunderstorm", "Furtună cu grindină", "Thunderstorm with hail"),
    99: ("thunderstorm", "Furtună severă", "Severe thunderstorm"),
}


class WeatherSourceError(RuntimeError):
    """Raised when an upstream weather or MeteoAlarm provider fails."""


@dataclass(frozen=True)
class HttpRequest:
    """Transport-agnostic HTTP request used by live weather pollers and tests."""

    method: str
    url: str
    headers: Mapping[str, str]
    timeout: float = HTTP_TIMEOUT_SEC


Transport = Callable[[HttpRequest], Any]


def urllib_transport(request: HttpRequest) -> Any:
    """Fetch JSON or CAP XML text over stdlib ``urllib``."""
    req = urllib.request.Request(request.url, headers=dict(request.headers), method=request.method)
    host = urllib.parse.urlsplit(request.url).netloc
    try:
        with urllib.request.urlopen(req, timeout=request.timeout) as response:
            raw = response.read().decode("utf-8")
            content_type = (response.headers.get("Content-Type") or "").lower()
            stripped = raw.lstrip()
            if "xml" in content_type or stripped.startswith("<"):
                return raw
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raise WeatherSourceError(f"{host} answered HTTP {exc.code}") from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise WeatherSourceError(f"{host} request failed: {type(exc).__name__}") from None


@dataclass(frozen=True)
class WeatherSlot:
    """Single hourly Costinești forecast point inside ``weather_costinesti.json``."""

    time_utc: str
    valid_until_utc: str
    temp_c: float
    feels_like_c: float
    condition_code: str
    condition_label_i18n: dict[str, str]
    precip_prob_pct: int
    precip_mm: float
    wind_kmh: float
    wind_gusts_kmh: float
    humidity_pct: int
    model_source: str

    def to_dict(self) -> dict[str, Any]:
        temp_int = int(round(self.temp_c))
        gusts_int = int(round(self.wind_gusts_kmh))
        en_cond = self.condition_label_i18n["en"]
        data = asdict(self)
        data["summary_pill"] = f"{en_cond} {temp_int}°C"
        data["card_summary"] = f"{temp_int}°C · {self.precip_prob_pct}% Rain · Gusts {gusts_int} km/h"
        data["card_summary_i18n"] = {
            "ro": f"{temp_int}°C · {self.precip_prob_pct}% Ploaie · Rafale {gusts_int} km/h",
            "en": data["card_summary"],
        }
        return data


@dataclass(frozen=True)
class MeteoAlarmAlert:
    """Normalized active MeteoAlarm CAP 1.2 warning record."""

    identifier: str
    level: str
    level_numeric: int
    event: str
    headline_ro: str
    headline_en: str
    area_desc: str
    effective_utc: str
    expires_utc: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def normalize_meteoalarm_level(raw_level: Any, severity: str | None = None) -> tuple[str, int]:
    """Normalize CAP 1.2 awareness level, Romanian color code, or severity to ``(LEVEL, numeric)``."""
    candidates = [raw_level, severity]
    for item in candidates:
        if item is None:
            continue
        if isinstance(item, int) and not isinstance(item, bool):
            if item >= 4:
                return ("RED", 4)
            if item == 3:
                return ("ORANGE", 3)
            if item == 2:
                return ("YELLOW", 2)
            return ("NONE", 1)
        token = str(item).strip().upper()
        if not token:
            continue
        if token.startswith(("4", "RED", "ROȘU", "ROSU", "COD RO", "EXTREME")):
            return ("RED", 4)
        if token.startswith(("3", "ORANGE", "PORTOCALIU", "COD PORTOCALIU", "SEVERE")):
            return ("ORANGE", 3)
        if token.startswith(("2", "YELLOW", "GALBEN", "COD GALBEN", "MODERATE")):
            return ("YELLOW", 2)
        if token in ("1", "GREEN", "NONE", "VERDE", "MINOR", "UNKNOWN", "0"):
            return ("NONE", 1)
    return ("NONE", 1)


def parse_meteoalarm_cap(
    payload: str | bytes | Mapping[str, Any] | Sequence[Any],
    *,
    now: datetime | None = None,
    region_tokens: tuple[str, ...] = DEFAULT_REGION_TOKENS,
) -> dict[str, Any]:
    """Parse MeteoAlarm CAP 1.2 XML or JSON alerts and evaluate Constanța storm state."""
    moment = _utc_now(now)
    raw_alerts: list[Mapping[str, Any]]
    if isinstance(payload, (str, bytes)):
        text = payload.decode("utf-8") if isinstance(payload, bytes) else payload
        stripped = text.lstrip()
        if stripped.startswith("<"):
            raw_alerts = _parse_cap_xml(stripped)
        else:
            decoded = json.loads(stripped) if stripped else {}
            raw_alerts = _extract_json_alerts(decoded)
    elif isinstance(payload, Mapping):
        raw_alerts = _extract_json_alerts(payload)
    elif isinstance(payload, Sequence):
        raw_alerts = [item for item in payload if isinstance(item, Mapping)]
    else:
        raise ValueError("Unsupported MeteoAlarm payload type")

    active: list[MeteoAlarmAlert] = []
    for idx, item in enumerate(raw_alerts):
        area_text = str(item.get("area_desc") or item.get("areaDesc") or item.get("region") or "").strip()
        geocodes = " ".join(str(g) for g in (item.get("geocodes") or ()))
        combined_region = f"{area_text} {geocodes}".upper()
        if combined_region.strip() and not any(tok.upper() in combined_region for tok in region_tokens):
            continue

        expires_raw = item.get("expires_utc") or item.get("expires")
        if expires_raw:
            expires_dt = _parse_utc_timestamp(str(expires_raw))
            if expires_dt <= moment:
                continue
        else:
            expires_dt = moment + timedelta(hours=6)

        effective_raw = item.get("effective_utc") or item.get("onset") or item.get("effective")
        effective_dt = _parse_utc_timestamp(str(effective_raw)) if effective_raw else moment

        level, numeric = normalize_meteoalarm_level(
            item.get("awareness_level") or item.get("level") or item.get("color"),
            severity=str(item.get("severity") or "") or None,
        )
        if level == "NONE":
            continue

        event = str(item.get("event") or "Coastal weather advisory").strip()
        headline_en = str(item.get("headline_en") or item.get("headline") or event).strip()
        headline_ro = str(item.get("headline_ro") or _default_ro_headline(level, event)).strip()
        identifier = str(item.get("identifier") or item.get("id") or f"cap-{idx + 1}").strip()

        active.append(
            MeteoAlarmAlert(
                identifier=identifier,
                level=level,
                level_numeric=numeric,
                event=event,
                headline_ro=headline_ro,
                headline_en=headline_en,
                area_desc=area_text or COSTINESTI_COUNTY,
                effective_utc=_iso_z(effective_dt),
                expires_utc=_iso_z(expires_dt),
            )
        )

    active.sort(key=lambda alert: (-alert.level_numeric, alert.effective_utc, alert.identifier))
    top_level = active[0].level if active else "NONE"
    top_numeric = active[0].level_numeric if active else 1
    return build_meteoalarm_summary(top_level, top_numeric, active)


def build_meteoalarm_summary(
    level: str,
    level_numeric: int,
    active_alerts: Sequence[MeteoAlarmAlert],
    *,
    max_gusts_kmh: float = 0.0,
) -> dict[str, Any]:
    """Assemble the canonical ``meteoalarm`` block for ``weather_costinesti.json``."""
    storm_recommended = (level in STORM_TRIGGER_LEVELS) or (max_gusts_kmh >= STORM_GUST_THRESHOLD_KMH)
    banner_i18n = _build_banner_i18n(level, active_alerts, max_gusts_kmh)
    return {
        "region_code": "RO-CT",
        "region_name": COSTINESTI_COUNTY,
        "level": level,
        "level_numeric": level_numeric,
        "storm_mode_recommended": storm_recommended,
        "active_alerts": [alert.to_dict() for alert in active_alerts],
        "banner_i18n": banner_i18n,
    }


def _build_banner_i18n(
    level: str,
    active_alerts: Sequence[MeteoAlarmAlert],
    max_gusts_kmh: float,
) -> dict[str, str] | None:
    if level == "RED":
        return {
            "ro": "Cod Roșu Constanța: furtună severă — urmați coridoarele de evacuare și adăposturile pe Hartă.",
            "en": "MeteoAlarm Red Constanța: severe storm — follow shelter and exit corridors on the Map.",
        }
    if level == "ORANGE":
        return {
            "ro": "Cod Portocaliu Constanța: rafale puternice pe litoral — verificați punctele de adăpost pe Hartă.",
            "en": "MeteoAlarm Orange Constanța: strong coastal gusts — check shelter points on the Map.",
        }
    if level == "YELLOW":
        summary_ro = active_alerts[0].headline_ro if active_alerts else "vânt și averse pe litoral"
        summary_en = active_alerts[0].headline_en if active_alerts else "coastal wind and showers"
        return {
            "ro": f"Cod Galben Constanța: {summary_ro}.",
            "en": f"MeteoAlarm Yellow Constanța: {summary_en}.",
        }
    if max_gusts_kmh >= STORM_GUST_THRESHOLD_KMH:
        return {
            "ro": f"Avertizare rafale Costinești ({int(round(max_gusts_kmh))} km/h) — activați modul furtună.",
            "en": f"Costinești gust advisory ({int(round(max_gusts_kmh))} km/h) — Storm Mode recommended.",
        }
    return None


def _default_ro_headline(level: str, event: str) -> str:
    prefix = {"YELLOW": "Cod Galben", "ORANGE": "Cod Portocaliu", "RED": "Cod Roșu"}.get(level, "Informare")
    return f"{prefix} {COSTINESTI_COUNTY}: {event}"


def _parse_cap_xml(xml_text: str) -> list[Mapping[str, Any]]:
    root = ET.fromstring(xml_text)
    ns = ""
    if root.tag.startswith("{"):
        ns = root.tag.split("}", 1)[0] + "}"
    alert_id = _xml_text(root, f"{ns}identifier") or "cap-xml"

    out: list[dict[str, Any]] = []
    for info in root.findall(f"{ns}info"):
        event = _xml_text(info, f"{ns}event") or "Weather Alert"
        headline = _xml_text(info, f"{ns}headline") or event
        severity = _xml_text(info, f"{ns}severity")
        effective = _xml_text(info, f"{ns}onset") or _xml_text(info, f"{ns}effective")
        expires = _xml_text(info, f"{ns}expires")

        awareness_level: str | None = None
        for param in info.findall(f"{ns}parameter"):
            value_name = (_xml_text(param, f"{ns}valueName") or "").lower()
            if "awareness_level" in value_name or "level" in value_name:
                awareness_level = _xml_text(param, f"{ns}value")
                break

        areas: list[str] = []
        geocodes: list[str] = []
        for area in info.findall(f"{ns}area"):
            desc = _xml_text(area, f"{ns}areaDesc")
            if desc:
                areas.append(desc)
            for geo in area.findall(f"{ns}geocode"):
                val = _xml_text(geo, f"{ns}value")
                if val:
                    geocodes.append(val)

        out.append(
            {
                "identifier": alert_id,
                "event": event,
                "headline": headline,
                "severity": severity,
                "awareness_level": awareness_level,
                "effective": effective,
                "expires": expires,
                "areaDesc": ", ".join(areas),
                "geocodes": geocodes,
            }
        )
    return out


def _xml_text(parent: ET.Element, tag: str) -> str | None:
    node = parent.find(tag)
    if node is None or node.text is None:
        return None
    stripped = node.text.strip()
    return stripped or None


def _extract_json_alerts(payload: Any) -> list[Mapping[str, Any]]:
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, Mapping)]
    if isinstance(payload, Mapping):
        for key in ("alerts", "warnings", "features", "items"):
            val = payload.get(key)
            if isinstance(val, list):
                normalized: list[Mapping[str, Any]] = []
                for entry in val:
                    if isinstance(entry, Mapping) and isinstance(entry.get("properties"), Mapping):
                        normalized.append(entry["properties"])
                    elif isinstance(entry, Mapping):
                        normalized.append(entry)
                return normalized
        if "event" in payload or "awareness_level" in payload or "level" in payload:
            return [payload]
    return []


def fetch_anm_alaro4(
    anm_url: str,
    *,
    transport: Transport = urllib_transport,
) -> list[WeatherSlot]:
    """Fetch Romanian ANM ALARO-4 (4 km) Costinești forecast JSON."""
    payload = transport(HttpRequest("GET", anm_url, {"Accept": "application/json"}))
    if not isinstance(payload, Mapping):
        raise WeatherSourceError("ANM ALARO-4 returned non-object payload")
    items = payload.get("hourly") or payload.get("slots") or []
    if not isinstance(items, list) or not items:
        raise WeatherSourceError("ANM ALARO-4 returned empty forecast slots")
    slots: list[WeatherSlot] = []
    for raw in items[:DEFAULT_FORECAST_HOURS]:
        if not isinstance(raw, Mapping):
            continue
        start_dt = _parse_utc_timestamp(str(raw["time_utc"]))
        code = int(raw.get("wmo_code", 0))
        slots.append(
            _make_slot(
                start_dt=start_dt,
                temp_c=float(raw["temp_c"]),
                feels_like_c=float(raw.get("feels_like_c", raw["temp_c"])),
                wmo_code=code,
                precip_prob_pct=int(raw.get("precip_prob_pct", 0)),
                precip_mm=float(raw.get("precip_mm", 0.0)),
                wind_kmh=float(raw.get("wind_kmh", 0.0)),
                wind_gusts_kmh=float(raw.get("wind_gusts_kmh", raw.get("wind_kmh", 0.0))),
                humidity_pct=int(raw.get("humidity_pct", 60)),
                model_source="ANM_ALARO4_4KM",
            )
        )
    if not slots:
        raise WeatherSourceError("ANM ALARO-4 contained no valid hourly slots")
    return slots


def fetch_open_meteo(
    lat: float = COSTINESTI_LAT,
    lng: float = COSTINESTI_LNG,
    *,
    base_url: str = OPEN_METEO_URL,
    transport: Transport = urllib_transport,
    hours: int = DEFAULT_FORECAST_HOURS,
) -> list[WeatherSlot]:
    """Fetch Open-Meteo (DWD ICON-EU 6.5 km + ECMWF IFS 9 km) for Costinești."""
    params = urllib.parse.urlencode(
        {
            "latitude": f"{lat:.3f}",
            "longitude": f"{lng:.3f}",
            "hourly": (
                "temperature_2m,apparent_temperature,precipitation_probability,"
                "precipitation,weather_code,wind_speed_10m,wind_gusts_10m,relative_humidity_2m"
            ),
            "models": "icon_eu,ecmwf_ifs025",
            "forecast_days": "2",
            "timezone": "UTC",
        }
    )
    payload = transport(HttpRequest("GET", f"{base_url}?{params}", {"Accept": "application/json"}))
    if not isinstance(payload, Mapping):
        raise WeatherSourceError("Open-Meteo returned non-object payload")
    hourly = payload.get("hourly")
    if not isinstance(hourly, Mapping):
        raise WeatherSourceError("Open-Meteo payload missing hourly section")

    times = hourly.get("time") or []
    temps = hourly.get("temperature_2m") or []
    if not isinstance(times, list) or not isinstance(temps, list) or not times:
        raise WeatherSourceError("Open-Meteo returned empty hourly series")

    count = min(len(times), len(temps), hours)
    slots: list[WeatherSlot] = []
    for idx in range(count):
        start_dt = _parse_utc_timestamp(str(times[idx]))
        temp_c = float(temps[idx])
        feels = float(_series_at(hourly, "apparent_temperature", idx, temp_c))
        wmo = int(_series_at(hourly, "weather_code", idx, 0))
        pop = int(_series_at(hourly, "precipitation_probability", idx, 0))
        rain = float(_series_at(hourly, "precipitation", idx, 0.0))
        wind = float(_series_at(hourly, "wind_speed_10m", idx, 0.0))
        gusts = float(_series_at(hourly, "wind_gusts_10m", idx, wind))
        humidity = int(_series_at(hourly, "relative_humidity_2m", idx, 60))
        slots.append(
            _make_slot(
                start_dt=start_dt,
                temp_c=temp_c,
                feels_like_c=feels,
                wmo_code=wmo,
                precip_prob_pct=pop,
                precip_mm=rain,
                wind_kmh=wind,
                wind_gusts_kmh=gusts,
                humidity_pct=humidity,
                model_source="OPEN_METEO_ICON_EU_ECMWF",
            )
        )
    return slots


def fetch_openweathermap_fallback(
    api_key: str,
    lat: float = COSTINESTI_LAT,
    lng: float = COSTINESTI_LNG,
    *,
    base_url: str = OPENWEATHER_URL,
    transport: Transport = urllib_transport,
    hours: int = DEFAULT_FORECAST_HOURS,
) -> list[WeatherSlot]:
    """Commercial fallback via OpenWeatherMap One Call 3.0."""
    params = urllib.parse.urlencode(
        {
            "lat": f"{lat:.3f}",
            "lon": f"{lng:.3f}",
            "units": "metric",
            "exclude": "minutely,daily",
            "appid": api_key,
        }
    )
    payload = transport(HttpRequest("GET", f"{base_url}?{params}", {"Accept": "application/json"}))
    if not isinstance(payload, Mapping):
        raise WeatherSourceError("OpenWeatherMap returned non-object payload")
    hourly = payload.get("hourly")
    if not isinstance(hourly, list) or not hourly:
        raise WeatherSourceError("OpenWeatherMap returned empty hourly array")

    slots: list[WeatherSlot] = []
    for item in hourly[:hours]:
        if not isinstance(item, Mapping):
            continue
        start_dt = datetime.fromtimestamp(int(item["dt"]), tz=timezone.utc)
        temp_c = float(item["temp"])
        pop_pct = int(round(float(item.get("pop", 0.0)) * 100))
        wind_kmh = float(item.get("wind_speed", 0.0)) * 3.6
        gusts_kmh = float(item.get("wind_gust", item.get("wind_speed", 0.0))) * 3.6
        weather_id = int(((item.get("weather") or [{}])[0]).get("id", 800))
        wmo_code = _owm_id_to_wmo(weather_id)
        slots.append(
            _make_slot(
                start_dt=start_dt,
                temp_c=temp_c,
                feels_like_c=float(item.get("feels_like", temp_c)),
                wmo_code=wmo_code,
                precip_prob_pct=pop_pct,
                precip_mm=float((item.get("rain") or {}).get("1h", 0.0)),
                wind_kmh=wind_kmh,
                wind_gusts_kmh=gusts_kmh,
                humidity_pct=int(item.get("humidity", 60)),
                model_source="OPENWEATHER_ONECALL_3",
            )
        )
    if not slots:
        raise WeatherSourceError("OpenWeatherMap contained no valid hourly slots")
    return slots


def sandbox_costinesti_forecast(
    now: datetime,
    *,
    hours: int = DEFAULT_FORECAST_HOURS,
    meteoalarm_level: str = "NONE",
) -> tuple[list[WeatherSlot], dict[str, Any]]:
    """Deterministic coastal Costinești festival forecast & MeteoAlarm state for offline mode."""
    base_hour = now.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    level, numeric = normalize_meteoalarm_level(meteoalarm_level)
    alerts: list[MeteoAlarmAlert] = []
    if level != "NONE":
        alerts.append(
            MeteoAlarmAlert(
                identifier=f"sandbox-ro-ct-{level.lower()}",
                level=level,
                level_numeric=numeric,
                event="Coastal wind & thunderstorm advisory" if level != "YELLOW" else "Coastal wind gusts",
                headline_ro=_default_ro_headline(level, "rafale costiere"),
                headline_en=f"MeteoAlarm {level.title()} Constanța: coastal wind advisory",
                area_desc=f"{COSTINESTI_COUNTY} ({COSTINESTI_VENUE_NAME})",
                effective_utc=_iso_z(base_hour),
                expires_utc=_iso_z(base_hour + timedelta(hours=6)),
            )
        )

    # Hourly coastal profile indexed by UTC hour (Bucharest summer = UTC+3).
    slots: list[WeatherSlot] = []
    for offset in range(hours):
        slot_dt = base_hour + timedelta(hours=offset)
        bucharest_hour = (slot_dt.hour + 3) % 24
        temp_c, wmo_code, pop, wind, gusts, humidity = _coastal_diurnal_sample(bucharest_hour, level)
        slots.append(
            _make_slot(
                start_dt=slot_dt,
                temp_c=temp_c,
                feels_like_c=temp_c + (0.5 if temp_c >= 25.0 else -0.5),
                wmo_code=wmo_code,
                precip_prob_pct=pop,
                precip_mm=round(max(0.0, (pop - 40) * 0.08), 1) if pop > 40 else 0.0,
                wind_kmh=wind,
                wind_gusts_kmh=gusts,
                humidity_pct=humidity,
                model_source="ANM_ALARO4_4KM",
            )
        )

    max_gusts = max((slot.wind_gusts_kmh for slot in slots[:6]), default=0.0)
    meteoalarm_state = build_meteoalarm_summary(level, numeric, alerts, max_gusts_kmh=max_gusts)
    return slots, meteoalarm_state


def build_weather_costinesti_document(
    slots: Sequence[WeatherSlot],
    meteoalarm_state: Mapping[str, Any],
    *,
    now: datetime,
    mode: str,
    forecast_source: str,
    models: Sequence[str],
    meteoalarm_source: str,
) -> dict[str, Any]:
    """Build the canonical ``weather_costinesti.json`` payload under the 23 KB ceiling."""
    if not slots:
        raise ValueError("At least one WeatherSlot is required")
    moment = _utc_now(now)
    current_slot = _select_current_slot(slots, moment)
    current_dict = current_slot.to_dict()

    doc: dict[str, Any] = {
        "schema_version": "1.0",
        "venue": {
            "slug": COSTINESTI_VENUE_SLUG,
            "name": COSTINESTI_VENUE_NAME,
            "county": COSTINESTI_COUNTY,
            "lat": COSTINESTI_LAT,
            "lng": COSTINESTI_LNG,
            "timezone": COSTINESTI_TIMEZONE,
        },
        "generated_at_utc": _iso_z(moment),
        "expires_at_utc": _iso_z(moment + timedelta(seconds=POLL_INTERVAL_SEC)),
        "cache_control": f"public, max-age={CACHE_MAX_AGE_SEC}, s-maxage={CACHE_MAX_AGE_SEC}",
        "poll_interval_sec": POLL_INTERVAL_SEC,
        "mode": mode,
        "sources": {
            "forecast": forecast_source,
            "models": list(models),
            "meteoalarm": meteoalarm_source,
        },
        "current": {
            "observed_at_utc": current_slot.time_utc,
            "temp_c": current_slot.temp_c,
            "feels_like_c": current_slot.feels_like_c,
            "condition_code": current_slot.condition_code,
            "condition_label_i18n": current_slot.condition_label_i18n,
            "precip_prob_pct": current_slot.precip_prob_pct,
            "precip_mm": current_slot.precip_mm,
            "wind_kmh": current_slot.wind_kmh,
            "wind_gusts_kmh": current_slot.wind_gusts_kmh,
            "humidity_pct": current_slot.humidity_pct,
            "summary_pill": current_dict["summary_pill"],
            "card_summary": current_dict["card_summary"],
        },
        "meteoalarm": dict(meteoalarm_state),
        "hourly": [slot.to_dict() for slot in slots],
    }

    # Ensure compact JSON strictly satisfies the <= 23 KB offline mobile cache budget.
    while _encoded_size(doc) > MAX_WEATHER_JSON_BYTES and len(doc["hourly"]) > 12:
        doc["hourly"].pop()
    validate_weather_schema(doc)
    return doc


def validate_weather_schema(doc: Mapping[str, Any]) -> int:
    """Validate ``weather_costinesti.json`` schema & 23 KB budget; return UTF-8 byte size."""
    required_top = {
        "schema_version",
        "venue",
        "generated_at_utc",
        "expires_at_utc",
        "cache_control",
        "poll_interval_sec",
        "mode",
        "sources",
        "current",
        "meteoalarm",
        "hourly",
    }
    missing = required_top - set(doc.keys())
    if missing:
        raise ValueError(f"weather_costinesti.json missing keys: {sorted(missing)}")

    venue = doc["venue"]
    if not isinstance(venue, Mapping):
        raise ValueError("venue must be an object")
    if abs(float(venue.get("lat", 0.0)) - COSTINESTI_LAT) > 0.01:
        raise ValueError("venue.lat must match Costinești Beach (43.952)")
    if abs(float(venue.get("lng", 0.0)) - COSTINESTI_LNG) > 0.01:
        raise ValueError("venue.lng must match Costinești Beach (28.638)")

    meteoalarm = doc["meteoalarm"]
    if not isinstance(meteoalarm, Mapping) or meteoalarm.get("level") not in METEOALARM_LEVELS:
        raise ValueError(f"meteoalarm.level must be one of {METEOALARM_LEVELS}")

    hourly = doc["hourly"]
    if not isinstance(hourly, list) or not hourly:
        raise ValueError("hourly must be a non-empty list")

    byte_size = _encoded_size(doc)
    if byte_size > MAX_WEATHER_JSON_BYTES:
        raise ValueError(f"weather_costinesti.json exceeds {MAX_WEATHER_JSON_BYTES} bytes ({byte_size})")
    return byte_size


def map_weather_to_performance(
    doc: Mapping[str, Any],
    effective_start_utc: str | datetime,
    effective_end_utc: str | datetime | None = None,
) -> dict[str, Any]:
    """Map an artist's set window ``[effective_start_utc, effective_end_utc]`` onto cached weather offline."""
    start_dt = _parse_utc_timestamp(effective_start_utc) if isinstance(effective_start_utc, str) else _utc_now(effective_start_utc)
    end_dt = (
        _parse_utc_timestamp(effective_end_utc)
        if isinstance(effective_end_utc, str)
        else (_utc_now(effective_end_utc) if effective_end_utc is not None else start_dt + timedelta(hours=1))
    )

    hourly = doc.get("hourly") or []
    if not hourly:
        raise ValueError("weather document has no hourly slots")

    matching: list[Mapping[str, Any]] = []
    for entry in hourly:
        slot_start = _parse_utc_timestamp(str(entry["time_utc"]))
        slot_end = _parse_utc_timestamp(str(entry["valid_until_utc"]))
        if slot_start < end_dt and slot_end > start_dt:
            matching.append(entry)

    selected = matching[0] if matching else min(
        hourly,
        key=lambda entry: abs((_parse_utc_timestamp(str(entry["time_utc"])) - start_dt).total_seconds()),
    )
    peak_gusts = max((float(item["wind_gusts_kmh"]) for item in matching), default=float(selected["wind_gusts_kmh"]))
    max_rain_prob = max((int(item["precip_prob_pct"]) for item in matching), default=int(selected["precip_prob_pct"]))
    temp_int = int(round(float(selected["temp_c"])))
    gusts_int = int(round(peak_gusts))
    cond_en = selected["condition_label_i18n"]["en"]
    return {
        "effective_start_utc": _iso_z(start_dt),
        "effective_end_utc": _iso_z(end_dt),
        "temp_c": float(selected["temp_c"]),
        "condition_code": selected["condition_code"],
        "precip_prob_pct": max_rain_prob,
        "wind_gusts_kmh": peak_gusts,
        "summary_pill": f"{cond_en} {temp_int}°C",
        "card_summary": f"{temp_int}°C · {max_rain_prob}% Rain · Gusts {gusts_int} km/h",
        "meteoalarm_level": doc["meteoalarm"]["level"],
        "storm_mode_recommended": bool(doc["meteoalarm"]["storm_mode_recommended"]),
    }


def write_weather_json(doc: Mapping[str, Any], output_path: Path) -> Path:
    """Atomically write validated ``weather_costinesti.json`` to disk."""
    validate_weather_schema(doc)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    tmp_path = output_path.with_suffix(f"{output_path.suffix}.tmp")
    tmp_path.write_text(serialized, encoding="utf-8")
    tmp_path.replace(output_path)
    return output_path


def poll_costinesti_weather(
    *,
    now: datetime | None = None,
    environ: Mapping[str, str] | None = None,
    transport: Transport = urllib_transport,
    output_path: Path | None = None,
    dry_run: bool = False,
    sandbox_meteoalarm_level: str = "NONE",
) -> dict[str, Any]:
    """Poll ANM ALARO-4 / Open-Meteo / MeteoAlarm with offline deterministic fallback."""
    env = os.environ if environ is None else environ
    moment = _utc_now(now)
    force_sandbox = dry_run or env.get("STAGEBUDDY_FORCE_SANDBOX", "").strip().lower() in ("1", "true", "yes")

    anm_url = env.get("ANM_ALARO_URL", "").strip()
    open_meteo_enabled = env.get("OPEN_METEO_ENABLED", "").strip().lower() in ("1", "true", "yes") or bool(
        env.get("OPEN_METEO_URL", "").strip()
    )
    openweather_key = env.get("OPENWEATHER_API_KEY", "").strip()
    meteoalarm_url = env.get("METEOALARM_FEED_URL", "").strip()

    slots: list[WeatherSlot] | None = None
    forecast_source = "alaro4_open_meteo_sandbox"
    models: list[str] = ["ANM_ALARO4_4KM", "DWD_ICON_EU_6.5KM", "ECMWF_IFS_9KM"]
    mode = "sandbox"

    if not force_sandbox:
        if anm_url:
            try:
                slots = fetch_anm_alaro4(anm_url, transport=transport)
                forecast_source = "anm_alaro4"
                models = ["ANM_ALARO4_4KM"]
                mode = "live"
            except Exception as exc:
                LOGGER.warning("ANM ALARO-4 poll failed, failing over to Open-Meteo: %s", exc)

        if slots is None and open_meteo_enabled:
            open_meteo_url = env.get("OPEN_METEO_URL", "").strip() or OPEN_METEO_URL
            try:
                slots = fetch_open_meteo(base_url=open_meteo_url, transport=transport)
                forecast_source = "open_meteo"
                models = ["DWD_ICON_EU_6.5KM", "ECMWF_IFS_9KM"]
                mode = "live"
            except Exception as exc:
                LOGGER.warning("Open-Meteo poll failed, trying OpenWeatherMap fallback: %s", exc)

        if slots is None and openweather_key:
            try:
                slots = fetch_openweathermap_fallback(openweather_key, transport=transport)
                forecast_source = "openweathermap_fallback"
                models = ["OPENWEATHER_ONECALL_3"]
                mode = "live"
            except Exception as exc:
                LOGGER.warning("OpenWeatherMap fallback failed, reverting to sandbox forecast: %s", exc)

    sandbox_slots, sandbox_meteoalarm = sandbox_costinesti_forecast(
        moment,
        meteoalarm_level=sandbox_meteoalarm_level,
    )
    if slots is None:
        slots = sandbox_slots

    meteoalarm_state: dict[str, Any] | None = None
    meteoalarm_source = "sandbox_cap_1_2"
    if not force_sandbox and meteoalarm_url:
        try:
            raw_cap = transport(HttpRequest("GET", meteoalarm_url, {"Accept": "application/xml, application/json"}))
            meteoalarm_state = parse_meteoalarm_cap(raw_cap, now=moment)
            meteoalarm_source = "meteoalarm_cap_1_2"
            mode = "live"
        except Exception as exc:
            LOGGER.warning("MeteoAlarm CAP 1.2 poll failed, using sandbox alert state: %s", exc)

    if meteoalarm_state is None:
        meteoalarm_state = sandbox_meteoalarm

    # Elevate storm_mode_recommended if live gusts exceed safety threshold even without CAP alert.
    max_gusts = max((slot.wind_gusts_kmh for slot in slots[:6]), default=0.0)
    if max_gusts >= STORM_GUST_THRESHOLD_KMH and not meteoalarm_state.get("storm_mode_recommended"):
        meteoalarm_state = {
            **meteoalarm_state,
            "storm_mode_recommended": True,
            "banner_i18n": meteoalarm_state.get("banner_i18n")
            or _build_banner_i18n(meteoalarm_state["level"], (), max_gusts),
        }

    doc = build_weather_costinesti_document(
        slots,
        meteoalarm_state,
        now=moment,
        mode=mode,
        forecast_source=forecast_source,
        models=models,
        meteoalarm_source=meteoalarm_source,
    )

    target_path = output_path or _env_path(env, "STAGEBUDDY_WEATHER_OUTPUT_PATH")
    if target_path is not None and not dry_run:
        write_weather_json(doc, target_path)

    return doc


class WeatherPoller:
    """Scheduled 15-minute Costinești weather poller writing ``weather_costinesti.json``."""

    def __init__(
        self,
        *,
        environ: Mapping[str, str] | None = None,
        transport: Transport = urllib_transport,
        output_path: Path | None = None,
    ) -> None:
        self._environ = environ
        self._transport = transport
        self._output_path = output_path

    def poll_once(
        self,
        *,
        now: datetime | None = None,
        dry_run: bool = False,
        sandbox_meteoalarm_level: str = "NONE",
    ) -> dict[str, Any]:
        return poll_costinesti_weather(
            now=now,
            environ=self._environ,
            transport=self._transport,
            output_path=self._output_path,
            dry_run=dry_run,
            sandbox_meteoalarm_level=sandbox_meteoalarm_level,
        )

    def run_loop(
        self,
        max_iterations: int | None = None,
        *,
        interval_sec: float = POLL_INTERVAL_SEC,
        sleep_fn: Callable[[float], None] = time.sleep,
        stop_event: threading.Event | None = None,
        now_fn: Callable[[], datetime] | None = None,
    ) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        iteration = 0
        while True:
            if stop_event is not None and stop_event.is_set():
                break
            results.append(self.poll_once(now=now_fn() if now_fn is not None else None))
            iteration += 1
            if max_iterations is not None and iteration >= max_iterations:
                break
            if stop_event is not None and stop_event.is_set():
                break
            sleep_fn(interval_sec)
        return results


def _make_slot(
    *,
    start_dt: datetime,
    temp_c: float,
    feels_like_c: float,
    wmo_code: int,
    precip_prob_pct: int,
    precip_mm: float,
    wind_kmh: float,
    wind_gusts_kmh: float,
    humidity_pct: int,
    model_source: str,
) -> WeatherSlot:
    cond_code, label_ro, label_en = _WMO_CONDITIONS.get(wmo_code, ("partly_cloudy", "Parțial noros", "Partly cloudy"))
    return WeatherSlot(
        time_utc=_iso_z(start_dt),
        valid_until_utc=_iso_z(start_dt + timedelta(hours=1)),
        temp_c=round(temp_c, 1),
        feels_like_c=round(feels_like_c, 1),
        condition_code=cond_code,
        condition_label_i18n={"ro": label_ro, "en": label_en},
        precip_prob_pct=max(0, min(100, int(precip_prob_pct))),
        precip_mm=round(max(0.0, precip_mm), 2),
        wind_kmh=round(max(0.0, wind_kmh), 1),
        wind_gusts_kmh=round(max(0.0, wind_gusts_kmh), 1),
        humidity_pct=max(0, min(100, int(humidity_pct))),
        model_source=model_source,
    )


def _coastal_diurnal_sample(local_hour: int, level: str) -> tuple[float, int, int, float, float, int]:
    # Warm sunny Romanian Black Sea festival curve: 21:30 stage slot ~20°C Clear, afternoon ~27°C.
    if 12 <= local_hour <= 17:
        base = (27.0, 0, 10, 15.0, 24.0, 52)
    elif 18 <= local_hour <= 20:
        base = (23.0, 1, 10, 14.0, 22.0, 60)
    elif 21 <= local_hour <= 23:
        base = (20.0, 0, 5, 11.0, 18.0, 66)
    elif 0 <= local_hour <= 5:
        base = (18.5, 0, 5, 9.0, 15.0, 72)
    else:
        base = (22.5, 0, 10, 12.0, 19.0, 62)

    temp_c, wmo_code, pop, wind, gusts, humidity = base
    if level == "YELLOW":
        return (temp_c - 1.5, 80, max(pop, 45), wind + 14.0, gusts + 22.0, min(95, humidity + 12))
    if level == "ORANGE":
        return (temp_c - 3.0, 95, max(pop, 75), wind + 26.0, max(62.0, gusts + 36.0), min(98, humidity + 20))
    if level == "RED":
        return (temp_c - 4.5, 99, max(pop, 90), wind + 38.0, max(82.0, gusts + 52.0), 98)
    return base


def _owm_id_to_wmo(weather_id: int) -> int:
    if weather_id == 800:
        return 0
    if weather_id in (801, 802):
        return 2
    if weather_id in (803, 804):
        return 3
    if 200 <= weather_id < 300:
        return 95
    if 300 <= weather_id < 400:
        return 51
    if 500 <= weather_id < 600:
        return 63
    if 700 <= weather_id < 800:
        return 45
    return 1


def _series_at(hourly: Mapping[str, Any], key: str, idx: int, default: Any) -> Any:
    arr = hourly.get(key)
    if isinstance(arr, list) and idx < len(arr) and arr[idx] is not None:
        return arr[idx]
    return default


def _select_current_slot(slots: Sequence[WeatherSlot], now: datetime) -> WeatherSlot:
    for slot in slots:
        start_dt = _parse_utc_timestamp(slot.time_utc)
        end_dt = _parse_utc_timestamp(slot.valid_until_utc)
        if start_dt <= now < end_dt:
            return slot
    return slots[0]


def _parse_utc_timestamp(raw: str) -> datetime:
    cleaned = raw.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _utc_now(now: datetime | None) -> datetime:
    return (now or datetime.now(timezone.utc)).astimezone(timezone.utc).replace(microsecond=0)


def _iso_z(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _encoded_size(doc: Mapping[str, Any]) -> int:
    return len(json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def _env_path(env: Mapping[str, str], name: str) -> Path | None:
    value = env.get(name, "").strip()
    return Path(value) if value else None


__all__ = [
    "CACHE_MAX_AGE_SEC",
    "COSTINESTI_COUNTY",
    "COSTINESTI_LAT",
    "COSTINESTI_LNG",
    "COSTINESTI_TIMEZONE",
    "COSTINESTI_VENUE_NAME",
    "COSTINESTI_VENUE_SLUG",
    "MAX_WEATHER_JSON_BYTES",
    "METEOALARM_INTERVAL_SEC",
    "METEOALARM_LEVELS",
    "MeteoAlarmAlert",
    "POLL_INTERVAL_SEC",
    "STORM_GUST_THRESHOLD_KMH",
    "STORM_TRIGGER_LEVELS",
    "WeatherPoller",
    "WeatherSlot",
    "WeatherSourceError",
    "build_meteoalarm_summary",
    "build_weather_costinesti_document",
    "fetch_anm_alaro4",
    "fetch_open_meteo",
    "fetch_openweathermap_fallback",
    "map_weather_to_performance",
    "normalize_meteoalarm_level",
    "parse_meteoalarm_cap",
    "poll_costinesti_weather",
    "sandbox_costinesti_forecast",
    "validate_weather_schema",
    "write_weather_json",
]
