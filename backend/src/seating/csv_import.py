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


class _FieldError(Exception):
    pass


def _clean_fields(name: str, household: str, group: str, raw_tags) -> tuple:
    """Trimmed (name, household or None, group or None, frozenset tags); raises _FieldError."""
    name = name.strip()
    if not name:
        raise _FieldError("name is empty")
    if len(name) > MAX_NAME:
        raise _FieldError(f"name is longer than {MAX_NAME} characters")
    household = household.strip()
    if len(household) > MAX_FIELD:
        raise _FieldError(f"household is longer than {MAX_FIELD} characters")
    group = group.strip()
    if len(group) > MAX_FIELD:
        raise _FieldError(f"group is longer than {MAX_FIELD} characters")
    tags: set[str] = set()
    for raw in raw_tags:
        tag = raw.strip().lower()
        if not tag:
            continue
        if tag not in TAGS:
            raise _FieldError(f"unknown tag '{tag}' (allowed: {', '.join(TAGS)})")
        tags.add(tag)
    return name, household or None, group or None, frozenset(tags)


def guest_from_row(row, guest_id: str, where: str) -> Guest:
    """One late-RSVP GuestRow (R2 F3): the CSV columns as JSON. `name` is required;
    `household`, `group` are strings or null; `tags` is a ';'-separated string or a list;
    `elder` and `wheelchair` are optional booleans that add the tag. Raises INVALID_GUEST
    with a message starting with `where`."""

    def bad(message: str) -> ValidationError:
        return ValidationError("INVALID_GUEST", f"{where}: {message}")

    if not isinstance(row, dict):
        raise bad("must be an object")
    texts = {}
    for key in ("name", "household", "group"):
        v = row.get(key)
        if v is None:
            v = ""
        if not isinstance(v, str):
            raise bad(f"{key} must be a string")
        texts[key] = v
    raw_tags = row.get("tags")
    if raw_tags is None:
        raw_tags = []
    elif isinstance(raw_tags, str):
        raw_tags = raw_tags.split(";")
    elif not (isinstance(raw_tags, list) and all(isinstance(t, str) for t in raw_tags)):
        raise bad("tags must be a string or a list of strings")
    raw_tags = list(raw_tags)
    for tag in TAGS:
        flag = row.get(tag)
        if flag is None:
            continue
        if not isinstance(flag, bool):
            raise bad(f"{tag} must be true or false")
        if flag:
            raw_tags.append(tag)
    try:
        name, household, group, tags = _clean_fields(
            texts["name"], texts["household"], texts["group"], raw_tags
        )
    except _FieldError as exc:
        raise bad(str(exc)) from None
    return Guest(id=guest_id, name=name, household=household, group=group, tags=tags)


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
        try:
            name, household, group, tags = _clean_fields(
                cell(row, "name"),
                cell(row, "household"),
                cell(row, "group"),
                cell(row, "tags").split(";"),
            )
        except _FieldError as exc:
            raise _bad(line, str(exc)) from None
        guests.append(
            Guest(
                id=f"g{len(guests) + 1:03d}",
                name=name,
                household=household,
                group=group,
                tags=tags,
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
