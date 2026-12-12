"""`trends_playbook_v{ts}.md` synthesiser and `video_templates` row builder.

One playbook is consumed by humans (bilingual filming tips) and by Agent 2
(one fenced ``yaml`` edit recipe per trend). The same recipe dicts are stored
in `video_templates.recipe_yaml`, so the Markdown and the database rows can
never drift apart.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .models import TrendCluster
from .recipes import CATEGORY_STYLES, bilingual, build_recipe, validate_recipe
from .yaml_emit import dump_yaml

TEMPLATE_ID_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "https://stagebuddy.ro/video_templates")
PREVIEW_BASE_URL = "https://cdn.stagebuddy.ro/previews"
PLAYBOOK_FILE_PREFIX = "trends_playbook_"


@dataclass(frozen=True)
class ScanStats:
    candidates_scanned: int
    candidates_accepted: int
    freshness_window_hours: float
    regions: tuple[str, ...]
    mode: str
    rejections: dict[str, int]


def playbook_version(now: datetime) -> str:
    return "v" + now.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def playbook_filename(version: str) -> str:
    return f"{PLAYBOOK_FILE_PREFIX}{version}.md"


def build_template_row(cluster: TrendCluster, rank: int, now: datetime) -> dict[str, Any]:
    """Return one `video_templates` row (SPEC 4.2 column names)."""
    style = CATEGORY_STYLES[cluster.category]
    recipe = build_recipe(cluster)
    validate_recipe(recipe)
    return {
        "id": str(uuid.uuid5(TEMPLATE_ID_NAMESPACE, cluster.trend_id)),
        "trend_id": cluster.trend_id,
        "trend_rank": rank,
        "category": cluster.category,
        "title_i18n": bilingual(style.title, cluster),
        "target_age_range": style.target_age_range,
        "theme_i18n": dict(style.theme),
        "duration_sec": style.duration_sec,
        "preview_video_url": f"{PREVIEW_BASE_URL}/{cluster.trend_id}.mp4",
        "preview_card_theme": "plum" if rank % 2 == 1 else "navy",
        "usage_count": 0,
        "recipe_yaml": recipe,
        "is_active": True,
        "updated_at": _iso(now),
    }


def build_templates(clusters: tuple[TrendCluster, ...], now: datetime) -> list[dict[str, Any]]:
    return [build_template_row(cluster, rank, now) for rank, cluster in enumerate(clusters, start=1)]


def render_markdown(
    version: str,
    now: datetime,
    clusters: tuple[TrendCluster, ...],
    templates: list[dict[str, Any]],
    stats: ScanStats,
) -> str:
    frontmatter = {
        "playbook_version": version,
        "generated_at": _iso(now),
        "source_mode": stats.mode,
        "regions": list(stats.regions),
        "candidates_scanned": stats.candidates_scanned,
        "candidates_accepted": stats.candidates_accepted,
        "clusters_selected": len(clusters),
        "freshness_window_hours": stats.freshness_window_hours,
        "rejections": stats.rejections,
        "score_formula": "(views * 0.1) + likes",
        "pii_policy": "handles, avatars and comments stripped at ingestion",
    }
    sections = [
        f"---\n{dump_yaml(frontmatter)}---",
        f"# StageBuddy Trends Playbook {version}",
        "Ghid de filmare generat automat la fiecare 6 ore. / "
        "Filming guide generated automatically every 6 hours.",
    ]
    if not clusters:
        sections.append(
            "Niciun trend nu a trecut filtrele de calitate în această rundă. / "
            "No trend passed the quality gates in this run."
        )
    sections.extend(
        _trend_section(cluster, template) for cluster, template in zip(clusters, templates)
    )
    return "\n\n".join(sections) + "\n"


def write_playbook(output_dir: Path, version: str, markdown: str) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    path = output_dir / playbook_filename(version)
    path.write_text(markdown, encoding="utf-8")
    return path


def _trend_section(cluster: TrendCluster, template: dict[str, Any]) -> str:
    style = CATEGORY_STYLES[cluster.category]
    title = template["title_i18n"]
    best = cluster.members[0]
    return "\n".join(
        [
            f"## #{template['trend_rank']} {title['ro']} / {title['en']}",
            "",
            f"- trend_id: `{cluster.trend_id}`",
            f"- category: `{cluster.category}` · target: {template['target_age_range']}"
            f" · duration: {template['duration_sec']}s",
            f"- momentum: `{cluster.badge}` · score: {best.score:,.0f}"
            f" · velocity: {best.velocity:,.0f}/h · clips: {len(cluster.members)}",
            "",
            f"**Sfat (RO):** {style.tip['ro']}",
            "",
            f"**Tip (EN):** {style.tip['en']}",
            "",
            "```yaml",
            dump_yaml(template["recipe_yaml"]).rstrip("\n"),
            "```",
        ]
    )


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
