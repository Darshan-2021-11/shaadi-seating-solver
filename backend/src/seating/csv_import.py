"""Guest CSV import (ARCHITECTURE.md §4.8)."""

import csv
import io

from seating.errors import ValidationError
from seating.models import TAGS, Guest

MAX_GUESTS = 400
MAX_NAME = 60
MAX_FIELD = 40


def _bad(line: int, message: str) -> ValidationError:
    return ValidationError("CSV_BAD_ROW", f"line {line}: {message}")


def _blank(row: list[str]) -> bool:
    return not any(c.strip() for c in row)


def parse_guests_csv(text: str) -> list[Guest]:
    if text.startswith("﻿"):
        text = text[1:]
    reader = csv.reader(io.StringIO(text))
    header: list[str] | None = None
    for row in reader:
        if not _blank(row):
            header = [c.strip().casefold() for c in row]
            break
    if header is None:
        raise ValidationError("CSV_EMPTY", "The CSV file is empty")
    if "name" not in header:
        raise ValidationError("CSV_MISSING_NAME_COLUMN", "The header has no 'name' column")
    col = {k: header.index(k) for k in ("name", "household", "group", "tags") if k in header}

    def cell(row: list[str], key: str) -> str:
        i = col.get(key)
        if i is None or i >= len(row):
            return ""
        return row[i].strip()

    guests: list[Guest] = []
    for row in reader:
        if _blank(row):
            continue
        line = reader.line_num
        if len(guests) >= MAX_GUESTS:
            raise ValidationError("CSV_TOO_MANY_ROWS", f"The CSV has more than {MAX_GUESTS} guests")
        name = cell(row, "name")
        if not name:
            raise _bad(line, "name is empty")
        if len(name) > MAX_NAME:
            raise _bad(line, f"name is longer than {MAX_NAME} characters")
        household = cell(row, "household")
        if len(household) > MAX_FIELD:
            raise _bad(line, f"household is longer than {MAX_FIELD} characters")
        group = cell(row, "group")
        if len(group) > MAX_FIELD:
            raise _bad(line, f"group is longer than {MAX_FIELD} characters")
        tags: set[str] = set()
        for raw in cell(row, "tags").split(";"):
            tag = raw.strip().lower()
            if not tag:
                continue
            if tag not in TAGS:
                raise _bad(line, f"unknown tag '{tag}' (allowed: {', '.join(TAGS)})")
            tags.add(tag)
        guests.append(
            Guest(
                id=f"g{len(guests) + 1:03d}",
                name=name,
                household=household or None,
                group=group or None,
                tags=frozenset(tags),
            )
        )
    if not guests:
        raise ValidationError("CSV_EMPTY", "The CSV file has a header but no guests")
    return guests


def summarize_guests(guests: list[Guest]) -> dict:
    households = {
        g.household.strip().casefold()
        for g in guests
        if g.household is not None and g.household.strip()
    }
    groups = {g.group for g in guests if g.group is not None}
    return {
        "guests": len(guests),
        "households": len(households),
        "groups": len(groups),
        "elders": sum(1 for g in guests if "elder" in g.tags),
        "wheelchair": sum(1 for g in guests if "wheelchair" in g.tags),
    }
