"""Rebuild ATHENS_BAR_DEALS.json from the Athens_Bar_Deals.xlsx sheet scrubbed from @athensupdate.

Usage: python3 scripts/import-bar-deals.py path/to/Athens_Bar_Deals.xlsx
Needs openpyxl. Reads the Deals tab only; the other tabs are views of it.
"""

import json
import re
import sys
from pathlib import Path

import openpyxl

SOURCE_URL = "https://www.instagram.com/athensupdate/"
CHECKED_ON = "2026-10"

# Sheet names that are venues already in VENUE_DATA.json or ATHENS_ADDITIONAL_VENUES.json.
# Their deals are merged into the existing record by id.
EXISTING = {
    "BarSouth": "bar_south",
    "Emporium": "empourium",
    "Five Bar": "five_bar",
    "Paloma Park": "paloma_park",
    "Silver": "silver_dollar",
    "Toppers": "toppers",
    "Union Fare": "union_fare",
}

# The sheet uses both spellings for the same bar.
ALIASES = {"City": "City Bar"}

# Deals that mention food, so the record can pass a dinner request.
SERVES_FOOD = {"Hotel Indigo", "Pauleys", "Senor Birds", "The Pine", "Tres Amigos"}


def status_of(recurrence: str) -> str:
    text = recurrence.lower()
    if "gameday only" in text:
        return "gameday_only"
    if text.startswith("likely"):
        return "likely_recurring_requires_recheck"
    return "posted_recurring_requires_recheck"


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower().replace("'", "")).strip("_")


def main(path: str) -> None:
    sheet = openpyxl.load_workbook(path, read_only=True)["Deals"]
    rows = list(sheet.iter_rows(values_only=True))
    header = rows[0]
    assert header[:7] == ("Day", "Venue", "Deal", "Hours / Notes", "Recurrence", "Caveat for bot", "Source"), header

    venues: dict[str, dict] = {}
    for day, name, deal, hours, recurrence, caveat, source in rows[1:]:
        if not name or not deal:
            continue
        name = ALIASES.get(name.strip(), name.strip())
        venue_id = EXISTING.get(name, slug(name))
        record = venues.setdefault(
            venue_id,
            {
                "id": venue_id,
                "name": name,
                "kind": "restaurant_bar" if name in SERVES_FOOD else "bar",
                "city": "Athens",
                "state": "GA",
                "record_status": "partial_verified",
                "last_checked": CHECKED_ON,
                "deals_only": venue_id in EXISTING.values(),
                "verified_facts": {},
                "user_tags": [],
                "deals": [],
                "research_gaps": ["Address, hours, and website not verified; record built from @athensupdate deal posts."],
                "sources": [{"url": SOURCE_URL, "checked_on": CHECKED_ON, "supports": "Weekly drink and food specials"}],
            },
        )
        entry = {
            "name": f"{day} specials",
            "days": [day],
            "summary": deal.strip(),
            "recurrence": recurrence,
            "source_url": SOURCE_URL,
            "source_name": source or "@athensupdate",
            "checked_on": CHECKED_ON,
            "status": status_of(recurrence or "Weekly"),
        }
        if hours:
            entry["time_window"] = hours.strip()
        if caveat:
            entry["limitations"] = caveat.strip()
        record["deals"].append(entry)

    out = {
        "schema_version": "1.0",
        "dataset_name": "WhatDaMove Athens bar deals from @athensupdate",
        "created_on": "2026-10-26",
        "coverage": f"{sum(len(v['deals']) for v in venues.values())} posted specials across {len(venues)} Athens bars, scrubbed from @athensupdate in October 2026. Specials change; not live inventory.",
        "verification_policy": {
            "only_verified_facts_are_factual": True,
            "deals_are_posted_not_confirmed": True,
            "gameday_only_deals_need_a_game": True,
        },
        "venues": sorted(venues.values(), key=lambda v: v["name"].lower()),
    }
    target = Path(__file__).resolve().parent.parent / "ATHENS_BAR_DEALS.json"
    target.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {target.name}: {out['coverage']}")


if __name__ == "__main__":
    main(sys.argv[1])
