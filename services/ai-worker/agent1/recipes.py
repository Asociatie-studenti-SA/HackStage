"""Agent 2 edit recipes and the bilingual creative copy for each category.

Every recipe honours the Hybrid Method C contract: the attendee's own footage
anchors at least 70% of runtime (`broll_slot_rules.max_ratio <= 0.30`), the
mix is 0.80 master track / 0.20 live crowd, and captions travel only as a
sidecar (`burn_into_video: false`).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .models import Category, TrendCluster
from .text import slugify

MASTER_TRACK_GAIN = 0.80
LIVE_CROWD_AMBIENCE_GAIN = 0.20
MAX_BROLL_RATIO = 0.30
MAX_SIDECAR_HASHTAGS = 5
BASE_HASHTAGS = ("#festival", "#stagebuddy")


@dataclass(frozen=True)
class CategoryStyle:
    bpm_range: tuple[int, int]
    sync_anchor: str
    cut_cadence_beats: dict[str, int]
    transitions: tuple[str, ...]
    color_lut_preset: str
    broll_ratio: float
    broll_lighting_tag: str
    broll_camera_motion: tuple[str, ...]
    duration_sec: int
    target_age_range: str
    title: dict[str, str]
    theme: dict[str, str]
    tip: dict[str, str]
    caption: dict[str, str]
    hashtag: str


CATEGORY_STYLES: dict[Category, CategoryStyle] = {
    "prietenie": CategoryStyle(
        bpm_range=(118, 128),
        sync_anchor="first_chorus_downbeat",
        cut_cadence_beats={"hook": 4, "drop": 2, "breather": 8},
        transitions=("whip_pan", "match_cut"),
        color_lut_preset="costinesti_golden_hour",
        broll_ratio=0.20,
        broll_lighting_tag="daylight",
        broll_camera_motion=("aerial_wide", "zoom_punch"),
        duration_sec=15,
        target_age_range="16-24",
        title={"ro": "Squad-ul la {song}", "en": "Squad goals on {song}"},
        theme={"ro": "Prietenie pe plajă", "en": "Beach friendship"},
        tip={
            "ro": "Filmează-ți gașca de aproape, cu toții în cadru, chiar înainte de refren. "
            "Ține telefonul vertical și lasă primele 2 secunde pentru reacția voastră.",
            "en": "Film your crew up close with everyone in frame just before the chorus. "
            "Keep the phone vertical and give your reaction the first 2 seconds.",
        },
        caption={
            "ro": "Gașca completă pe {song} de la {artist}!",
            "en": "Full squad vibing to {song} by {artist}!",
        },
        hashtag="#prietenie",
    ),
    "dans": CategoryStyle(
        bpm_range=(120, 132),
        sync_anchor="drop_downbeat",
        cut_cadence_beats={"hook": 4, "drop": 1, "breather": 8},
        transitions=("beat_flash", "zoom_punch"),
        color_lut_preset="stage_neon_punch",
        broll_ratio=0.25,
        broll_lighting_tag="night_laser",
        broll_camera_motion=("zoom_punch", "whip_pan"),
        duration_sec=12,
        target_age_range="16-22",
        title={"ro": "Provocarea de dans {song}", "en": "{song} dance challenge"},
        theme={"ro": "Dans în mulțime", "en": "Crowd dance"},
        tip={
            "ro": "Prinde-ți mișcarea în plan întreg, cu picioarele în cadru, exact pe drop. "
            "Repetă pasul de două ori ca editorul să aibă tăieturi curate pe beat.",
            "en": "Capture your move in a full-body shot, feet in frame, right on the drop. "
            "Repeat the step twice so the editor has clean on-beat cuts.",
        },
        caption={
            "ro": "Am prins pasul pe {song} de la {artist}!",
            "en": "Nailed the {song} step by {artist}!",
        },
        hashtag="#dans",
    ),
    "mancare": CategoryStyle(
        bpm_range=(100, 116),
        sync_anchor="verse_downbeat",
        cut_cadence_beats={"hook": 4, "drop": 2, "breather": 8},
        transitions=("match_cut", "speed_ramp"),
        color_lut_preset="street_food_warm",
        broll_ratio=0.15,
        broll_lighting_tag="daylight",
        broll_camera_motion=("aerial_wide",),
        duration_sec=10,
        target_age_range="18-30",
        title={"ro": "Gustul festivalului pe {song}", "en": "Festival bites on {song}"},
        theme={"ro": "Mâncare la festival", "en": "Festival food"},
        tip={
            "ro": "Arată prima mușcătură în prim-plan, cu lumina naturală din spatele tău. "
            "Fă o mișcare lentă spre farfurie ca hook-ul să pară apetisant.",
            "en": "Show the first bite in close-up with natural light behind you. "
            "Make a slow push toward the plate so the hook looks appetising.",
        },
        caption={
            "ro": "Cel mai bun snack de festival, pe {song} de la {artist}!",
            "en": "Best festival snack, scored by {song} from {artist}!",
        },
        hashtag="#mancare",
    ),
    "noapte": CategoryStyle(
        bpm_range=(124, 140),
        sync_anchor="drop_downbeat",
        cut_cadence_beats={"hook": 4, "drop": 1, "breather": 8},
        transitions=("strobe_cut", "light_leak"),
        color_lut_preset="night_laser_teal",
        broll_ratio=0.30,
        broll_lighting_tag="night_laser",
        broll_camera_motion=("aerial_wide", "zoom_punch"),
        duration_sec=18,
        target_age_range="18-28",
        title={"ro": "Nopțile de la Costinești pe {song}", "en": "Costinești nights on {song}"},
        theme={"ro": "Lasere și mulțime noaptea", "en": "Night lasers and crowd"},
        tip={
            "ro": "Îndreaptă camera spre scenă când pornesc laserele și ține cadrul stabil 3 secunde. "
            "Evită blițul ca să păstrezi culorile reale ale luminilor.",
            "en": "Point the camera at the stage as the lasers start and hold the frame for 3 seconds. "
            "Skip the flash to keep the real colours of the lights.",
        },
        caption={
            "ro": "Noaptea asta pe {song} de la {artist} nu se uită!",
            "en": "This night on {song} by {artist} is unforgettable!",
        },
        hashtag="#noapte",
    ),
    "general": CategoryStyle(
        bpm_range=(110, 128),
        sync_anchor="first_chorus_downbeat",
        cut_cadence_beats={"hook": 4, "drop": 2, "breather": 8},
        transitions=("whip_pan", "match_cut"),
        color_lut_preset="concert_unified",
        broll_ratio=0.25,
        broll_lighting_tag="daylight",
        broll_camera_motion=("whip_pan", "aerial_wide"),
        duration_sec=15,
        target_age_range="16-30",
        title={"ro": "Momentul tău pe {song}", "en": "Your moment on {song}"},
        theme={"ro": "Atmosferă de festival", "en": "Festival atmosphere"},
        tip={
            "ro": "Începe cu fața ta sau cu scena în primele 2 secunde, apoi întoarce camera spre mulțime. "
            "Filmează cel puțin 8 secunde ca să avem material pentru tot refrenul.",
            "en": "Open with your face or the stage in the first 2 seconds, then turn toward the crowd. "
            "Film at least 8 seconds so there is footage for the whole chorus.",
        },
        caption={
            "ro": "Trăiesc festivalul pe {song} de la {artist}!",
            "en": "Living the festival to {song} by {artist}!",
        },
        hashtag="#costinesti",
    ),
}


_UNKNOWN_ARTIST = {"ro": "artistul preferat", "en": "your favourite artist"}


def bilingual(texts: dict[str, str], cluster: TrendCluster) -> dict[str, str]:
    """Fill ``{song}`` / ``{artist}`` placeholders for both locales."""
    return {
        lang: texts[lang].format(song=cluster.song_title, artist=cluster.artist or _UNKNOWN_ARTIST[lang])
        for lang in ("ro", "en")
    }


def sidecar_hashtags(cluster: TrendCluster) -> list[str]:
    style = CATEGORY_STYLES[cluster.category]
    artist_tag = f"#{slugify(cluster.artist, 24).replace('-', '')}" if cluster.artist else ""
    tags = [*BASE_HASHTAGS, style.hashtag, artist_tag]
    unique = list(dict.fromkeys(tag for tag in tags if tag))
    return unique[:MAX_SIDECAR_HASHTAGS]


def build_recipe(cluster: TrendCluster) -> dict[str, Any]:
    style = CATEGORY_STYLES[cluster.category]
    return {
        "trend_id": cluster.trend_id,
        "bpm_range": list(style.bpm_range),
        "sync_anchor": style.sync_anchor,
        "master_track_gain": MASTER_TRACK_GAIN,
        "live_crowd_ambience_gain": LIVE_CROWD_AMBIENCE_GAIN,
        "cut_cadence_beats": dict(style.cut_cadence_beats),
        "transitions": list(style.transitions),
        "color_lut_preset": style.color_lut_preset,
        "broll_slot_rules": {
            "max_ratio": style.broll_ratio,
            "max_slots": 3,
            "lighting_tag": style.broll_lighting_tag,
            "camera_motion": list(style.broll_camera_motion),
            "rights_cleared_only": True,
        },
        "sidecar_caption_template": {
            **bilingual(style.caption, cluster),
            "hashtags": sidecar_hashtags(cluster),
            "burn_into_video": False,
        },
    }


def validate_recipe(recipe: dict[str, Any]) -> None:
    """Raise ``ValueError`` when a recipe breaks the Method C / sidecar contract."""
    broll = recipe["broll_slot_rules"]["max_ratio"]
    if not 0.0 <= broll <= MAX_BROLL_RATIO:
        raise ValueError(f"{recipe['trend_id']}: broll max_ratio {broll} exceeds {MAX_BROLL_RATIO}")
    sidecar = recipe["sidecar_caption_template"]
    if sidecar["burn_into_video"] is not False:
        raise ValueError(f"{recipe['trend_id']}: captions must stay in the sidecar")
    if len(sidecar["hashtags"]) > MAX_SIDECAR_HASHTAGS:
        raise ValueError(f"{recipe['trend_id']}: more than {MAX_SIDECAR_HASHTAGS} hashtags")
    if not sidecar.get("ro") or not sidecar.get("en"):
        raise ValueError(f"{recipe['trend_id']}: sidecar caption must be bilingual")
    gains = (recipe["master_track_gain"], recipe["live_crowd_ambience_gain"])
    if gains != (MASTER_TRACK_GAIN, LIVE_CROWD_AMBIENCE_GAIN):
        raise ValueError(f"{recipe['trend_id']}: audio gains must be 0.80 / 0.20")
